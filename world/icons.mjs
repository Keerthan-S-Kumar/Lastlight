const shapes={
 globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
 play:'<path d="m8 5 11 7-11 7z"/>',
 pause:'<path d="M8 5v14m8-14v14"/>',
 expand:'<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
 collapse:'<path d="M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6"/>',
 route:'<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6h6a3 3 0 0 1 0 6h-5a3 3 0 0 0 0 6h6"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
 moon:'<path d="M19.5 15.1A8.7 8.7 0 0 1 8.9 4.5a8.8 8.8 0 1 0 10.6 10.6Z"/>',
 ticket:'<path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4Zm11 0v2m0 2v2m0 2v2m0 1v1"/>',
 pulse:'<path d="M2 12h4l3-7 5 14 3-7h5"/>',
 history:'<path d="M3 11a9 9 0 1 1 2.5 7M3 5v6h6m3-4v5l3 2"/>',
 layers:'<path d="m12 3 10 5-10 5L2 8zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
 swap:'<path d="M7 20V4L3 8m4-4 4 4m6-4v16l-4-4m4 4 4-4"/>',
 train:'<rect x="5" y="3" width="14" height="15" rx="4"/><path d="M5 10h14m-7-7v7M8 15h1m6 0h1m-7 3-3 4m9-4 3 4"/>',
 moto:'<circle cx="5" cy="16.5" r="3.3"/><circle cx="19" cy="16.5" r="3.3"/><path d="m5 16.5 5-6h6l-4 6h-4m11 0-4-11h-3m-6 5h4"/>',
 car:'<path d="m3 11 2.5-6h13l2.5 6v7H3zm0 0h18M5 18v2m14-2v2M6 14h2m8 0h2"/>',
 walk:'<circle cx="14" cy="4.5" r="1.8"/><path d="m8 21 3-7 2-6-3 1-3 4m5-2 3 3 3 1m-7-1 4 4 1 4"/>',
 bike:'<circle cx="5.5" cy="17" r="4"/><circle cx="18.5" cy="17" r="4"/><path d="m5.5 17 4-8 4 8h-8m8 0 4-9m1 9-3-12h3m-10 3h4"/>',
 tune:'<path d="M3 6h7m4 0h7M3 12h12m4 0h2M3 18h3m4 0h11"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
 crosshair:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
 barrier:'<path d="M3 7h18v8H3zM6 15v5m12-5v5M4 13l5-6m1 8 7-8m-1 8 5-6"/>'
};
export function icon(name,classes=''){
 const out=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.65','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',class:'ico '+classes}))out.setAttribute(key,value);
 out.innerHTML=shapes[name]||'';return out;
}
export function drawIcons(root=document){for(const stub of root.querySelectorAll('[data-icon]'))stub.replaceWith(icon(stub.dataset.icon,stub.className))}

