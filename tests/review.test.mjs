import assert from "node:assert/strict"
import test from "node:test"
import {needsReview,parseReceiptWithGemini} from "../src/server/ai/gemini-receipt-parser.ts"
const zero={mode:"fixed",value:0}
const sample={merchant:"Warung",date:"2026-12-31",notes:"",taxEvidence:null,items:[{name:"Kopi",quantity:2,unitPrice:10000,lineTotal:20000}],tax:{mode:"percentage",value:10},taxTreatment:"excluded",serviceCharge:zero,discount:zero,subtotal:20000,total:22000}
test("flag inconsistent totals and handle included tax",()=>{
assert.equal(needsReview(sample),false)
assert.equal(needsReview({...sample,total:20000}),true)
assert.equal(needsReview({...sample,total:20000,taxTreatment:"included"}),false)
assert.equal(needsReview({...sample,total:null}),true)
})
test("fast pass escalates discrepancies, keeps a warning when both fail reconciliation",async t=>{
process.env.GEMINI_API_KEY="fake"
const calls=[]
const results=[sample,{...sample,total:23000},sample,{...sample,total:23000},{...sample,total:23000}]
t.mock.method(globalThis,"fetch",async url=>{
calls.push(String(url).split("/models/")[1].split(":")[0])
return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(results.shift())}]}}]})
})
await parseReceiptWithGemini("Kopi 20000")
assert.equal(calls.length,1)
assert.match((await parseReceiptWithGemini("Kopi 20000")).notes,/Periksa ulang/)
assert.deepEqual(calls,["gemini-3.5-flash-lite","gemini-3.5-flash-lite","gemini-3.8-flash"])
assert.match((await parseReceiptWithGemini("Kopi 20000")).notes,/Periksa ulang/)
})
