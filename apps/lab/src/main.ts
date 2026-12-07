import './styles/main.css';
// File imports have their own entry points. Opening them never constructs runtime clients or probes.
const host=document.getElementById('app')!;
const mode=()=>location.hash.startsWith('#replay')?'replay':location.hash==='#bench'?'bench':'lab';
const current=mode();
if(current==='replay')void import('./ui/replay-workspace').then(({ReplayWorkspace})=>new ReplayWorkspace(host));
else if(current==='bench')void import('./ui/bench-page').then(({BenchWorkspace})=>new BenchWorkspace(host));
else void import('./app').then(({LabApp})=>new LabApp(host));
window.addEventListener('hashchange',()=>{if(mode()!==current)location.reload();});
