import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { createSessionToken, hashSessionToken } from "../account-security.js";

const origin="https://botnexa-api.test";
const businessId="business-alpha";
const invoiceId="invoice-123";
function makeDatabase(options={}) {
  const calls=[], now=Date.now();
  return {
    calls,
    prepare(query) {
      const statement={query,args:[],bind(...args){this.args=args;return this;},
        async first() {
          calls.push({kind:"first",query,args:this.args});
          if(query.includes("FROM account_sessions s JOIN users u"))
            return {user_id:"user-alpha",created_at:now-1000,expires_at:now+3600000,revoked_at:null,user_status:"active",email_verified_at:now-2000};
          if(query.includes("FROM business_memberships"))
            return options.membership===undefined?{user_id:"user-alpha",business_id:businessId,role:"owner"}:options.membership;
          if(query.includes("SELECT id FROM businesses")) return {id:businessId};
          if(query.includes("FROM business_payments WHERE id")) return {id:"payment-1",amountMinor:1000};
          if(query.includes("FROM business_invoices WHERE id"))
            return options.invoice===false?null:(options.invoice||{id:invoiceId,invoiceNumber:"INV-1",status:"issued",currency:"PKR",totalMinor:2500});
          if(query.includes("SUM(amount_minor)")&&query.includes("business_payments"))
            return {paidMinor:options.paidMinor||0};
          return null;
        },
        async all() {
          calls.push({kind:"all",query,args:this.args});
          if(query.includes("FROM business_payments")) return {results:[{id:"payment-1",amountMinor:1000}]};
          return {results:[]};
        },
        async run() {
          calls.push({kind:"run",query,args:this.args});
          return {meta:{changes:1}};
        }
      };
      return statement;
    },
    async batch(statements) {
      calls.push({kind:"batch",statements:statements.map(x=>({query:x.query,args:x.args}))});
      if (options.batchError) throw options.batchError;
      return statements.map(()=>({meta:{changes:1}}));
    }
  };
}
async function request(path,method,body,options={}) {
  const token=createSessionToken(),db=options.db||makeDatabase(options);
  const response=await worker.fetch(new Request(origin+path,{
    method,
    headers:{Cookie:"bn_account="+token,...(method!=="GET"?{Origin:origin,"Content-Type":"application/json"}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  }),{ACCOUNT_AUTH_ENABLED:"true",BOTNEXA_DB:db,__testTokenHash:await hashSessionToken(token)});
  return {response,db};
}
const path="/account/businesses/"+businessId+"/payments";

test("payments GET list is scoped to selected business",async()=>{
  const {response,db}=await request(path,"GET");
  assert.equal(response.status,200);
  assert.equal((await response.json()).payments[0].amountMinor,1000);
  assert.deepEqual(db.calls.find(x=>x.query?.includes("FROM business_payments WHERE business_id")).args,[businessId]);
});
test("payments GET detail is tenant-scoped",async()=>{
  const {response,db}=await request(path+"/payment-1","GET");
  assert.equal(response.status,200);
  assert.deepEqual(db.calls.find(x=>x.query?.includes("FROM business_payments WHERE id")).args,["payment-1",businessId]);
});
test("payment POST atomically creates finance income and immutable receipt",async()=>{
  const {response,db}=await request(path,"POST",{invoiceId,amountMinor:1000,paymentMethod:"cash",externalReference:"cash-001",paidAt:1234});
  assert.equal(response.status,201);
  const data=await response.json();
  assert.equal(data.remainingMinor,1500);
  const batch=db.calls.find(x=>x.kind==="batch");
  assert.equal(batch.statements.length,2);
  assert.match(batch.statements[0].query,/business_finance_entries/);
  assert.deepEqual(batch.statements[0].args.slice(1,4),[businessId,"user-alpha","Invoice payment INV-1"]);
  assert.deepEqual(batch.statements[0].args.slice(4),[1000,"PKR","cash-001",1234,businessId]);
  assert.match(batch.statements[1].query,/business_payments/);
  assert.deepEqual(batch.statements[1].args.slice(1,3),[businessId,invoiceId]);
  assert.equal(batch.statements[1].args[4],"user-alpha");
  assert.equal(batch.statements[1].args[5],1000);
});
test("payment POST maps duplicate external reference constraint to conflict",async()=>{
  const duplicateError=new Error("UNIQUE constraint failed: business_payments.business_id, business_payments.external_reference");
  const {response,db}=await request(path,"POST",{invoiceId,amountMinor:100,paymentMethod:"cash",externalReference:"cash-001"},{batchError:duplicateError});
  assert.equal(response.status,409);
  assert.match((await response.json()).error,/duplicates an external reference/);
  assert.equal(db.calls.filter(x=>x.kind==="batch").length,1);
});
test("payment POST returns controlled service error when atomic batch fails",async()=>{
  const {response,db}=await request(path,"POST",{invoiceId,amountMinor:100,paymentMethod:"cash"},{batchError:new Error("D1 batch transaction failed")});
  assert.equal(response.status,503);
  assert.match((await response.json()).error,/temporarily unavailable/);
  assert.equal(db.calls.filter(x=>x.kind==="batch").length,1);
});
test("payment POST maps database overpayment race to conflict",async()=>{
  const {response}=await request(path,"POST",{invoiceId,amountMinor:100,paymentMethod:"cash"},{batchError:new Error("payment_exceeds_invoice_balance")});
  assert.equal(response.status,409);
  assert.match((await response.json()).error,/exceeds the remaining balance/);
});
test("payment POST maps invoice state race to conflict",async()=>{
  const {response}=await request(path,"POST",{invoiceId,amountMinor:100,paymentMethod:"cash"},{batchError:new Error("payment_invoice_not_payable")});
  assert.equal(response.status,409);
  assert.match((await response.json()).error,/changed; reload and try again/);
});
test("payment POST rejects overpayment before writing",async()=>{
  const {response,db}=await request(path,"POST",{invoiceId,amountMinor:2001,paymentMethod:"cash"},{paidMinor:500});
  assert.equal(response.status,409);
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});
test("payment POST rejects draft invoices",async()=>{
  const {response,db}=await request(path,"POST",{invoiceId,amountMinor:100,paymentMethod:"cash"},{invoice:{id:invoiceId,invoiceNumber:"INV-1",status:"draft",currency:"PKR",totalMinor:2500}});
  assert.equal(response.status,409);
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});
test("payment POST rejects invoices outside selected business",async()=>{
  const {response,db}=await request(path,"POST",{invoiceId,amountMinor:100,paymentMethod:"cash"},{invoice:false});
  assert.equal(response.status,404);
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});
test("payment POST validates amount and method",async()=>{
  const {response,db}=await request(path,"POST",{invoiceId,amountMinor:1.5,paymentMethod:"crypto"});
  assert.equal(response.status,400);
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});
test("staff cannot record payments",async()=>{
  const membership={user_id:"user-alpha",business_id:businessId,role:"staff"};
  const {response,db}=await request(path,"POST",{invoiceId,amountMinor:100,paymentMethod:"cash"},{membership});
  assert.equal(response.status,403);
  assert.equal(db.calls.some(x=>x.kind==="batch"),false);
});
test("payments reject update and delete methods",async()=>{
  const {response}=await request(path+"/payment-1","DELETE");
  assert.equal(response.status,405);
});
