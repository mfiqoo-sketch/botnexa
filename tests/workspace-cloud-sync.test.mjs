import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { createSessionToken, hashSessionToken } from "../account-security.js";

const origin="https://botnexa-api.test",businessId="business-alpha";
function makeDb(options={}) {
 const calls=[],now=Date.now();
 return {calls,prepare(query){const statement={query,args:[],bind(...args){this.args=args;return this;},async first(){calls.push({kind:"first",query,args:this.args});if(query.includes("FROM account_sessions s JOIN users u"))return {user_id:"user-alpha",created_at:now-1000,expires_at:now+3600000,revoked_at:null,user_status:"active",email_verified_at:now-2000};if(query.includes("FROM business_memberships"))return options.membership===undefined?{user_id:"user-alpha",business_id:businessId,role:"owner"}:options.membership;if(query.includes("SELECT revision, updated_at AS updatedAt FROM business_workspace_state"))return calls.some(call=>call.kind==="run"&&call.query.includes("INSERT INTO business_workspace_state"))?{revision:(options.current?.revision??0)+1,updatedAt:now}:options.current||null;if(query.includes("SELECT revision FROM business_workspace_state"))return options.current||null;if(query.includes("FROM business_workspace_state"))return options.current||null;return null;},async run(){calls.push({kind:"run",query,args:this.args});return {meta:{changes:options.changes??1}};}};return statement;}};
}
async function send(method,body,options={}){const token=createSessionToken(),db=options.db||makeDb(options),headers={Cookie:"bn_account="+token};if(method!=="GET"){headers.Origin=options.origin||origin;headers["Content-Type"]=options.contentType||"application/json";}const response=await worker.fetch(new Request(origin+"/account/businesses/"+(options.businessId||businessId)+"/workspace-state",{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),{ACCOUNT_AUTH_ENABLED:"true",BOTNEXA_DB:db,__testTokenHash:await hashSessionToken(token)});return {response,db};}
const state={profile:{businessName:"Example",businessType:"Services",businessEmail:"",businessPhone:"",businessAbout:""},records:{services:[],customers:[],orders:[],inventory:[],finance:[],projects:[]},assistants:[]};
test("workspace cloud state is isolated behind business membership",async()=>{const {response,db}=await send("GET",undefined,{businessId:"other-business",membership:null});assert.equal(response.status,403);assert.equal(db.calls.some(x=>x.query.includes("business_workspace_state")),false);});
test("workspace cloud reads return empty revision zero for a new business",async()=>{const {response}=await send("GET");assert.equal(response.status,200);assert.deepEqual(await response.json(),{revision:0,state:null,updatedAt:null});});
test("workspace cloud writes require same-origin JSON and owner/admin access",async()=>{const badOrigin=await send("PUT",{revision:0,state},{origin:"https://attacker.example"});assert.equal(badOrigin.response.status,403);const staff=await send("PUT",{revision:0,state},{membership:{user_id:"user-alpha",business_id:businessId,role:"staff"}});assert.equal(staff.response.status,403);});
test("workspace cloud writes validate schema and bounded revision",async()=>{const invalid=await send("PUT",{revision:-1,state});assert.equal(invalid.response.status,400);const invalidState=await send("PUT",{revision:0,state:{...state,records:{orders:"not-an-array"}}});assert.equal(invalidState.response.status,400);});
test("workspace cloud write uses optimistic revision compare-and-swap",async()=>{const {response,db}=await send("PUT",{revision:0,state});assert.equal(response.status,200);const write=db.calls.find(x=>x.kind==="run"&&x.query.includes("INSERT INTO business_workspace_state"));assert.ok(write);assert.match(write.query,/WHERE business_workspace_state.revision = ?/);assert.equal(write.args[0],businessId);assert.equal(write.args[3],0);});
test("workspace cloud stale revision returns conflict and current revision",async()=>{const {response}=await send("PUT",{revision:2,state},{changes:0,current:{revision:3}});assert.equal(response.status,409);assert.equal((await response.json()).revision,3);});
test("workspace cloud rejects a nonzero revision when no snapshot exists",async()=>{const {response}=await send("PUT",{revision:7,state});assert.equal(response.status,409);assert.equal((await response.json()).revision,0);});

import fs from "node:fs";

test("workspace cloud-sync UI uses same-origin account APIs and protects existing snapshots",()=>{
 const html=fs.readFileSync("public/workspace.html","utf8");
 assert.match(html,/id="workspaceCloudSync"/);
 assert.match(html,/fetch\(url,\{credentials:"same-origin",cache:"no-store"/);
 assert.match(html,/\/account\/me/);
 assert.match(html,/\/account\/businesses/);
 assert.match(html,/\/workspace-state/);
 assert.match(html,/Load the existing cloud backup first to prevent accidental overwrite/);
 assert.match(html,/if\(hasCloudData&&!loaded\)/);
 assert.match(html,/method:"PUT",headers:\{"Content-Type":"application\/json"\}/);
 assert.match(html,/sessionStorage\.setItem\("botnexa-cloud-loaded-business"/);
 assert.match(html,/localStorage\.setItem\("botnexa-business-profile"/);
 assert.match(html,/localStorage\.setItem\("botnexa-business-records-v1"/);
 assert.match(html,/localStorage\.setItem\("botnexa-ai-clones-v1"/);
});
