import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { createSessionToken, hashSessionToken } from "../account-security.js";

const origin="https://botnexa-api.test", businessId="business-alpha", itemId="stock-1";
function database(options={}) {
 const calls=[], now=Date.now();
 return {calls,
  prepare(query){const st={query,args:[],bind(...args){this.args=args;return this;},
   async first(){calls.push({kind:"first",query,args:this.args});
    if(query.includes("FROM account_sessions s JOIN users u")) return {user_id:"user-alpha",created_at:now-1000,expires_at:now+3600000,revoked_at:null,user_status:"active",email_verified_at:now-2000};
    if(query.includes("FROM business_memberships")) return options.membership===undefined?{user_id:"user-alpha",business_id:businessId,role:"owner"}:options.membership;
    if(query.includes("SELECT id FROM businesses")) return {id:businessId};
    if(query.includes("SELECT id FROM business_inventory")) return options.itemExists===false?null:{id:itemId};
    return null;},
   async all(){calls.push({kind:"all",query,args:this.args});return {results:options.items===false?[]:[{id:itemId,name:"Panel"}]};},
   async run(){calls.push({kind:"run",query,args:this.args});return {meta:{changes:options.changes===undefined?1:options.changes}};}
  };return st;}
 };
}
async function call(path,method,body,options={}) {
 const token=createSessionToken(),db=options.db||database(options);
 const response=await worker.fetch(new Request(origin+path,{method,headers:{Cookie:"bn_account="+token,...(method!=="GET"?{Origin:origin,"Content-Type":"application/json"}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}),{ACCOUNT_AUTH_ENABLED:"true",BOTNEXA_DB:db,__testTokenHash:await hashSessionToken(token)});
 return {response,db};
}
test("inventory GET list is scoped by business",async()=>{
 const {response,db}=await call("/account/businesses/"+businessId+"/inventory","GET");
 assert.equal(response.status,200);assert.equal((await response.json()).inventory[0].name,"Panel");
 assert.deepEqual(db.calls.find(x=>x.query?.includes("FROM business_inventory")).args,[businessId]);
});
test("inventory POST records authenticated creator and business",async()=>{
 const {response,db}=await call("/account/businesses/"+businessId+"/inventory","POST",{name:"Panel",sku:"P-1",quantity:12,unit:"pcs",unitPriceMinor:25000});
 assert.equal(response.status,201);
 const insert=db.calls.find(x=>x.query?.includes("INSERT INTO business_inventory"));
 assert.deepEqual(insert.args.slice(1,4),[businessId,"user-alpha","Panel"]);
});
test("inventory PUT scopes update by item and business",async()=>{
 const {response,db}=await call("/account/businesses/"+businessId+"/inventory/"+itemId,"PUT",{name:"Panel revised",quantity:9});
 assert.equal(response.status,200);
 const update=db.calls.find(x=>x.query?.includes("UPDATE business_inventory"));
 assert.deepEqual(update.args.slice(-2),[itemId,businessId]);
});
test("inventory DELETE protects order history",async()=>{
 const {response,db}=await call("/account/businesses/"+businessId+"/inventory/"+itemId,"DELETE",undefined,{changes:0});
 assert.equal(response.status,409);
 const deletion=db.calls.find(x=>x.query?.includes("DELETE FROM business_inventory"));
 assert.match(deletion.query,/NOT EXISTS/);
 assert.deepEqual(deletion.args,[itemId,businessId,itemId,businessId]);
});
test("inventory DELETE returns not found for a missing item",async()=>{
 const {response,db}=await call("/account/businesses/"+businessId+"/inventory/"+itemId,"DELETE",undefined,{changes:0,itemExists:false});
 assert.equal(response.status,404);
 assert.equal(db.calls.some(x=>x.query?.includes("DELETE FROM business_inventory")),true);
});
test("staff cannot mutate inventory",async()=>{
 const membership={user_id:"user-alpha",business_id:businessId,role:"staff"};
 const {response,db}=await call("/account/businesses/"+businessId+"/inventory","POST",{name:"Panel"},{membership});
 assert.equal(response.status,403);assert.equal(db.calls.some(x=>x.kind==="run"),false);
});
test("inventory rejects invalid quantity and price",async()=>{
 const badQuantity=await call("/account/businesses/"+businessId+"/inventory","POST",{name:"Panel",quantity:-1});
 assert.equal(badQuantity.response.status,400);
 const badPrice=await call("/account/businesses/"+businessId+"/inventory","POST",{name:"Panel",quantity:1,unitPriceMinor:1.5});
 assert.equal(badPrice.response.status,400);
});
