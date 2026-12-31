import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { createSessionToken, hashSessionToken } from "../account-security.js";

const origin = "https://botnexa-api.test";
const businessId = "business-alpha";
const invoiceId = "invoice-123";

function makeDatabase(options = {}) {
  const calls = [], now = Date.now();
  return {
    calls,
    prepare(query) {
      const statement = { query, args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          calls.push({ kind:"first", query, args:this.args });
          if (query.includes("FROM account_sessions s JOIN users u"))
            return { user_id:"user-alpha", created_at:now-1000, expires_at:now+3600000, revoked_at:null, user_status:"active", email_verified_at:now-2000 };
          if (query.includes("FROM business_memberships"))
            return options.membership === undefined ? { user_id:"user-alpha", business_id:businessId, role:"owner" } : options.membership;
          if (query.includes("SELECT id FROM businesses")) return { id:businessId };
          if (query.includes("FROM business_customers")) return options.customer === false ? null : { id:"customer-1" };
          if (query.includes("FROM business_orders")) return options.order === false ? null : { id:"order-1" };
          if (query.includes("FROM business_invoices i WHERE i.id"))
            return { id:invoiceId, invoiceNumber:"INV-1", status:"draft", totalMinor:2500, paidMinor:0 };
          if (query.includes("FROM business_invoices WHERE id") && query.includes("SELECT status"))
            return options.invoice || { status:"draft", totalMinor:2500 };
          if (query.includes("SUM(amount_minor)") && query.includes("business_payments"))
            return { paidMinor: options.paidMinor || 0 };
          return null;
        },
        async all() {
          calls.push({ kind:"all", query, args:this.args });
          if (query.includes("FROM business_invoices")) return { results:[{id:invoiceId, invoiceNumber:"INV-1"}] };
          if (query.includes("FROM business_invoice_items")) return { results:[] };
          return { results:[] };
        },
        async run() {
          calls.push({kind:"run",query,args:this.args});
          if (options.invoiceUpdateError && query.includes("UPDATE business_invoices")) throw new Error(options.invoiceUpdateError);
          return {meta:{changes:1}};
        }
      };
      return statement;
    },
    async batch(statements) {
      calls.push({kind:"batch",statements:statements.map(x=>({query:x.query,args:x.args}))});
      return statements.map(()=>({meta:{changes:1}}));
    }
  };
}
async function request(path, method, body, options={}) {
  const token=createSessionToken(), db=options.db||makeDatabase(options);
  const response=await worker.fetch(new Request(origin+path,{
    method,
    headers:{Cookie:"bn_account="+token,...(method!=="GET"?{Origin:origin,"Content-Type":"application/json"}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  }),{ACCOUNT_AUTH_ENABLED:"true",BOTNEXA_DB:db,__testTokenHash:await hashSessionToken(token)});
  return {response,db};
}

test("invoice GET list is scoped to selected business",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/invoices","GET");
  assert.equal(response.status,200);
  assert.equal((await response.json()).invoices[0].invoiceNumber,"INV-1");
  assert.deepEqual(db.calls.find(x=>x.query?.includes("FROM business_invoices i")).args,[businessId]);
});

test("invoice GET detail scopes invoice and immutable line snapshots",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/invoices/"+invoiceId,"GET");
  assert.equal(response.status,200);
  const calls=db.calls.filter(x=>x.query?.includes("FROM business_invoice"));
  assert.deepEqual(calls[0].args,[invoiceId,businessId]);
  assert.deepEqual(calls[1].args,[invoiceId,businessId]);
});

test("invoice POST snapshots line prices and batches tenant-scoped records",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/invoices","POST",{
    invoiceNumber:"INV-2",customerId:"customer-1",orderId:"order-1",
    items:[{description:"Service",quantity:2,unitPriceMinor:1250}],
    discountMinor:200,taxMinor:100,dueAt:5000
  });
  assert.equal(response.status,201);
  const data=await response.json();
  assert.equal(data.subtotalMinor,2500);
  assert.equal(data.totalMinor,2400);
  const batch=db.calls.find(x=>x.kind==="batch");
  assert.equal(batch.statements.length,2);
  assert.deepEqual(batch.statements[0].args.slice(1,6),[businessId,"user-alpha","customer-1","order-1","INV-2"]);
  assert.match(batch.statements[1].query,/business_invoice_items/);
  assert.deepEqual(batch.statements[1].args.slice(1,7),[businessId,batch.statements[1].args[2],"Service",2,1250,2500]);
});

test("invoice POST rejects customer or order outside tenant",async()=>{
  const payload={invoiceNumber:"INV-3",items:[{description:"Item",quantity:1,unitPriceMinor:100}]};
  const customer=await request("/account/businesses/"+businessId+"/invoices","POST",{...payload,customerId:"foreign"},{customer:false});
  assert.equal(customer.response.status,400);
  assert.equal(customer.db.calls.some(x=>x.kind==="batch"),false);
  const order=await request("/account/businesses/"+businessId+"/invoices","POST",{...payload,orderId:"foreign"},{order:false});
  assert.equal(order.response.status,400);
  assert.equal(order.db.calls.some(x=>x.kind==="batch"),false);
});

test("invoice POST rejects unsafe amounts and discount above subtotal",async()=>{
  const badAmount=await request("/account/businesses/"+businessId+"/invoices","POST",{
    invoiceNumber:"INV-4",items:[{description:"Item",quantity:1,unitPriceMinor:1.5}]
  });
  assert.equal(badAmount.response.status,400);
  const badDiscount=await request("/account/businesses/"+businessId+"/invoices","POST",{
    invoiceNumber:"INV-5",discountMinor:101,items:[{description:"Item",quantity:1,unitPriceMinor:100}]
  });
  assert.equal(badDiscount.response.status,400);
});

test("staff cannot create or issue invoices",async()=>{
  const membership={user_id:"user-alpha",business_id:businessId,role:"staff"};
  const created=await request("/account/businesses/"+businessId+"/invoices","POST",{
    invoiceNumber:"INV-6",items:[{description:"Item",quantity:1,unitPriceMinor:100}]
  },{membership});
  assert.equal(created.response.status,403);
  assert.equal(created.db.calls.some(x=>x.kind==="batch"),false);
  const issued=await request("/account/businesses/"+businessId+"/invoices/"+invoiceId,"PUT",{status:"issued"},{membership});
  assert.equal(issued.response.status,403);
  assert.equal(issued.db.calls.some(x=>x.kind==="run"),false);
});

test("only draft invoices can be issued and update is tenant-scoped",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/invoices/"+invoiceId,"PUT",{status:"issued"});
  assert.equal(response.status,200);
  const update=db.calls.find(x=>x.query?.includes("UPDATE business_invoices"));
  assert.deepEqual(update.args.slice(4,7),[invoiceId,businessId,"draft"]);
});

test("invoices with payments cannot be voided",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/invoices/"+invoiceId,"PUT",{status:"void"},{invoice:{status:"issued",totalMinor:2500},paidMinor:500});
  assert.equal(response.status,409);
  assert.equal(db.calls.some(x=>x.query?.includes("UPDATE business_invoices")),false);
});


test("database blocks paid-invoice void race with conflict response",async()=>{
  const {response,db}=await request("/account/businesses/"+businessId+"/invoices/"+invoiceId,"PUT",{status:"void"},{invoice:{status:"issued",totalMinor:2500},paidMinor:0,invoiceUpdateError:"invoice_has_payments"});
  assert.equal(response.status,409);
  assert.match((await response.json()).error,/cannot be voided/);
  assert.equal(db.calls.some(x=>x.query?.includes("UPDATE business_invoices")),true);
});
