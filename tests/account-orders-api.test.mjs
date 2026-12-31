import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { createSessionToken, hashSessionToken } from "../account-security.js";

const origin = "https://botnexa-api.test";
const businessId = "business-alpha";
const orderId = "order-123";
function makeDatabase(options = {}) {
  const calls = [], now = Date.now();
  return {
    calls,
    prepare(query) {
      const statement = { query, args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          calls.push({ kind: "first", query, args: this.args });
          if (query.includes("FROM account_sessions s JOIN users u"))
            return { user_id: "user-alpha", created_at: now-1000, expires_at: now+3600000, revoked_at: null, user_status: "active", email_verified_at: now-2000 };
          if (query.includes("FROM business_memberships"))
            return options.membership === undefined ? { user_id:"user-alpha", business_id:businessId, role:"owner" } : options.membership;
          if (query.includes("SELECT id FROM businesses")) return { id: businessId };
          if (query.includes("FROM business_customers")) return options.customer === false ? null : { id:"customer-1" };
          if (query.includes("FROM business_inventory")) return options.inventory === false ? null : { id:"inventory-1" };
          if (query.includes("FROM business_orders WHERE id")) return { id:orderId, status:"new" };
          return null;
        },
        async all() {
          calls.push({ kind:"all", query, args:this.args });
          if (query.includes("FROM business_orders")) return { results:[{id:orderId, orderNumber:"A-1"}] };
          if (query.includes("FROM business_order_items")) return { results:[] };
          return { results:[] };
        },
        async run() {
          calls.push({kind:"run",query,args:this.args});
          if (options.updateError && query.includes("UPDATE business_orders")) throw new Error(options.updateError);
          return {meta:{changes:1}};
        }
      };
      return statement;
    },
    async batch(statements) {
      calls.push({kind:"batch", statements: statements.map(x=>({query:x.query,args:x.args}))});
      return statements.map(()=>({meta:{changes:1}}));
    }
  };
}
async function request(path, method, body, options={}) {
  const token=createSessionToken(), db=options.db||makeDatabase(options);
  const response=await worker.fetch(new Request(origin+path,{
    method,headers:{Cookie:"bn_account="+token,...(method!=="GET"?{Origin:origin,"Content-Type":"application/json"}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  }),{ACCOUNT_AUTH_ENABLED:"true",BOTNEXA_DB:db,__testTokenHash:await hashSessionToken(token)});
  return {response,db};
}
test("orders GET list is scoped to selected business",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/orders","GET");
  assert.equal(response.status,200);
  assert.equal((await response.json()).orders[0].orderNumber,"A-1");
  assert.deepEqual(db.calls.find(x=>x.query?.includes("FROM business_orders")).args,[businessId]);
});
test("orders GET detail scopes order and items to business",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/orders/"+orderId,"GET");
  assert.equal(response.status,200);
  const calls=db.calls.filter(x=>x.query?.includes("FROM business_order"));
  assert.deepEqual(calls[0].args,[orderId,businessId]);
  assert.deepEqual(calls[1].args,[orderId,businessId]);
});
test("orders POST verifies customer and atomically batches tenant-scoped order items",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/orders","POST",{
    orderNumber:"A-2",customerId:"customer-1",items:[{description:"Service",quantity:2,unitPriceMinor:1250}]
  });
  assert.equal(response.status,201);
  assert.equal((await response.json()).totalMinor,2500);
  const batch=db.calls.find(x=>x.kind==="batch");
  assert.equal(batch.statements.length,2);
  assert.deepEqual(batch.statements[0].args.slice(1,4),[businessId,"user-alpha","customer-1"]);
  assert.match(batch.statements[1].query,/business_order_items/);
  assert.deepEqual(batch.statements[1].args.slice(1,3),[businessId,batch.statements[1].args[2]]);
});
test("orders POST rejects a customer outside the business",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/orders","POST",{
    orderNumber:"A-3",customerId:"other-customer",items:[{description:"Item",quantity:1,unitPriceMinor:100}]
  },{customer:false});
  assert.equal(response.status,400);
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});
test("orders PUT preserves existing notes when notes are omitted",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/orders/"+orderId,"PUT",{status:"confirmed"});
  assert.equal(response.status,200);
  const update=db.calls.find(x=>x.query?.includes("UPDATE business_orders"));
  assert.equal(update.args[1],0);
  assert.equal(update.args[2],"");
  assert.match(update.query,/CASE WHEN \? = 1 THEN \? ELSE notes END/);
});
test("orders PUT only updates the selected tenant order",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/orders/"+orderId,"PUT",{status:"confirmed",notes:"Ready"});
  assert.equal(response.status,200);
  const update=db.calls.find(x=>x.query?.includes("UPDATE business_orders"));
  assert.deepEqual(update.args.slice(-2),[orderId,businessId]);
});
test("staff cannot create or update orders",async()=>{
  const membership={user_id:"user-alpha",business_id:businessId,role:"staff"};
  const {response,db}=await request("/account/businesses/"+businessId+"/orders","POST",{orderNumber:"A-4",items:[{description:"Item",quantity:1,unitPriceMinor:10}]},{membership});
  assert.equal(response.status,403);
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});

test("orders PUT maps database lifecycle rejection to conflict",async()=>{
  const {response}=await request("/account/businesses/"+businessId+"/orders/"+orderId,"PUT",
    {status:"completed",notes:"Skip not allowed"},{updateError:"invalid_order_status_transition"});
  assert.equal(response.status,409);
  assert.match((await response.json()).error,/transition/i);
});
