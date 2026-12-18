import test from "node:test";
import assert from "node:assert/strict";
import {localDesktopCheck,matchingDisplayScale} from "../src/app/localDiagnostics.ts";
test("display scale gates mismatched, invalid and mixed-DPI samples without reading coordinates",()=>{
  assert.ok(matchingDisplayScale(1.5,1.5));
  assert.ok(matchingDisplayScale(1.249999,1.25));
  assert.equal(matchingDisplayScale(1.25,1.5),false);
  assert.equal(matchingDisplayScale(Infinity,1),false);
  assert.equal(matchingDisplayScale(1,0),false);
});
test("local check emits only observed status and a real Windows disclaimer",()=>{
  const text=localDesktopCheck({native:true,trayReady:true,drawn:true,sample:"scale mismatch",path:"/private/file",secret:"secret-key",id:"machine-321"}).join(" ");
  assert.doesNotMatch(text,/private|key|machine-321/);
  assert.match(text,/waiting for the local display scale/i);
  assert.match(text,/doesn’t test real Windows/);
});
