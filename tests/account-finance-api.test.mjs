import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { createSessionToken, hashSessionToken } from "../account-security.js";

const origin="https://botnexa-api.test", businessId="business-alpha";
function database(options={}) {
 const calls=[], now=Date.now();
 return {calls,
  prepare(query){const st={query,args:[],bind(...args){this.args=args;return this;},
   async first(){calls.push({kind:"first",query,args:this.args});
    if(query.includes("FROM account_sessions s JOIN users u")) return {user_id:"user-alpha",created_at:now-1000,expires_at:now+3600000,revoked_at:null,user_status:"active",email_verified_at:now-2000};
    if(query.includes("FROM business_memberships")) return options.membership===undefined?{user_id:"user-alpha",business_id:businessId,role:"owner"}:options.membership;
    if(query.includes("SELECT id FROM businesses")) return {id:businessId};
    if(query.includes("SUM(CASE WHEN entry_type")) return {incomeMinor:options.income??12000,expenseMinor:options.expense??3500};
    if(query.includes("FROM business_finance_entries WHERE id")) return options.entry===false?null:{id:"entry-1",amountMinor:1200};
    return null;},
   async all(){calls.push({kind:"all",query,args:this.args});return {results:[{id:"entry-1",entryType:"income",amountMinor:1200}]};},
   async run(){calls.push({kind:"run",query,args:this.args});return {meta:{changes:1}};}
  };return st;}
 };
}
async function call(path,method,body,options={}) {
 const token=createSessionToken(),db=options.db||database(options);
 const response=await worker.fetch(new Request(origin+path,{method,headers:{Cookie:"bn_account="+token,...(method!=="GET"?{Origin:origin,"Content-Type":"application/json"}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}),{ACCOUNT_AUTH_ENABLED:"true",BOTNEXA_DB:db,__testTokenHash:await hashSessionToken(token)});
 return {response,db};
}
test("finance GET returns tenant-scoped ledger and calculated totals",async()=>{
 const {response,db}=await call("/account/businesses/"+businessId+"/finance","GET");
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.summary.incomeMinor,12000);
 assert.equal(data.summary.expenseMinor,3500);
 assert.equal(data.summary.balanceMinor,8500);
 assert.deepEqual(db.calls.find(x=>x.query?.includes("FROM business_finance_entries WHERE business_id")).args,[businessId]);
});
test("finance detail read scopes entry and business",async()=>{
 const {response,db}=await call("/account/businesses/"+businessId+"/finance/entry-1","GET");
 assert.equal(response.status,200);
 assert.deepEqual(db.calls.find(x=>x.query?.includes("FROM business_finance_entries WHERE id")).args,["entry-1",businessId]);
});
test("finance POST stores authenticated creator and PKR amount",async()=>{
 const {response,db}=await call("/account/businesses/"+businessId+"/finance","POST",{entryType:"income",category:"Sales",description:"Order settlement",amountMinor:12500,occurredAt:1000});
 assert.equal(response.status,201);
 const insert=db.calls.find(x=>x.query?.includes("INSERT INTO business_finance_entries"));
 assert.deepEqual(insert.args.slice(1,4),[businessId,"user-alpha","income"]);
 assert.equal(insert.args[6],12500);
 assert.equal(insert.args[7],"");
 assert.equal(insert.args[8],1000);
 assert.equal(insert.query.includes("'PKR'"),true);
 assert.equal(insert.args[5],"Order settlement");
});
test("finance rejects invalid type and unsafe amount",async()=>{
 const badType=await call("/account/businesses/"+businessId+"/finance","POST",{entryType:"transfer",category:"Other",amountMinor:100});
 assert.equal(badType.response.status,400);
 const badAmount=await call("/account/businesses/"+businessId+"/finance","POST",{entryType:"expense",category:"Rent",amountMinor:1.5});
 assert.equal(badAmount.response.status,400);
});
test("staff cannot create finance entries",async()=>{
 const membership={user_id:"user-alpha",business_id:businessId,role:"staff"};
 const {response,db}=await call("/account/businesses/"+businessId+"/finance","POST",{entryType:"expense",category:"Rent",amountMinor:100},{membership});
 assert.equal(response.status,403);
 assert.equal(db.calls.some(x=>x.kind==="run"),false);
});
test("finance ledger rejects update and delete methods",async()=>{
 const put=await call("/account/businesses/"+businessId+"/finance/entry-1","PUT",{amountMinor:1});
 assert.equal(put.response.status,405);
 const del=await call("/account/businesses/"+businessId+"/finance/entry-1","DELETE");
 assert.equal(del.response.status,405);
});
