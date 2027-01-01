// Original, offline fixtures. They use no external resources or provider calls.
const editorial = `<style>
body{background:#f4e9d9;color:#24242a;font:17px/26px Georgia,serif}
h1{font: bold 42px/46px Georgia,serif} p{max-width:36rem}
small{font:italic 13px/18px Arial,sans-serif}
</style><main><h1>Field notes</h1><p>Observations from a quiet garden.</p>
<small>Editorial caption</small></main>`;

const dense = `<style>
body{background:#e7edf2;font:14px/20px Arial,sans-serif;color:#24364a}
.panel{display:grid;grid-template-columns:1fr 1fr;gap:7px;padding:21px}
.tile{padding:14px;border:1px solid #24364a;border-radius:5px;background:white}
button{display:inline-flex;align-items:center;gap:7px;height:30px;background:#24364a;color:white;border:0}
button[aria-selected=true]{background:#446699} button:hover{background:#aa5500}
button.round{border-radius:999px} button.rounder{border-radius:9999px}
@media(max-width:600px){.panel{grid-template-columns:1fr}}
</style><main><h1>Inventory</h1><div class="panel"><div class="tile"><h2>Stock</h2>
<button class="round"><span>Open</span></button><button class="rounder">Close</button>
<button role="tab" aria-selected="true">Summary</button></div>
<div class="tile"><h2>Orders</h2><input aria-label="Filter"><table><tbody><tr><td>12 units</td></tr></tbody></table></div></div></main>`;

const marketing = `<style>
body{background:#20242b;color:white;font:16px/24px Arial,sans-serif}
section{display:flex;align-items:center;gap:19px;padding:38px}
button{padding:9px 19px;background:rgba(255,255,255,.3);color:white;border:0}
figure{background:linear-gradient(135deg,#cc6633,#224488);width:180px;height:150px}
svg{width:20px;height:20px;fill:none;stroke:white;stroke-width:2}
@media(max-width:600px){section{flex-direction:column}}
</style><main><section><div><h1>Make room</h1><p>Discover a different way to organize ideas.</p>
<button><svg viewBox="0 0 20 20"><path d="M2 10h16"/></svg><span>Explore</span></button></div>
<figure aria-label="Abstract color illustration"></figure></section></main>`;

export const designIntelligenceFixtures = { editorial, dense, marketing };
