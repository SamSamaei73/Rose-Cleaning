// Public geographic data only. Never reads application/customer data.
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const source = 'https://gis.london.gov.uk/arcgis/rest/services/apps/planning_data_map_02/MapServer/301';
const params = new URLSearchParams({ f:'json', where:'1=1', outFields:'name,gss_code', returnGeometry:'true', outSR:'27700', maxAllowableOffset:'90', geometryPrecision:'0' });
const raw = await (await fetch(`${source}/query?${params}`, {signal:AbortSignal.timeout(20000)})).text();
const data = JSON.parse(raw);
if (data.features?.length !== 33 || data.exceededTransferLimit) throw new Error('Expected all 33 London areas');
const points = data.features.flatMap(f=>f.geometry.rings.flat());
const minX = Math.min(...points.map(p=>p[0])), maxY = Math.max(...points.map(p=>p[1]));
const width = Math.max(...points.map(p=>p[0])) - minX, height = maxY - Math.min(...points.map(p=>p[1]));
const areas = data.features.map(f=>({code:f.attributes.gss_code,name:f.attributes.name,path:f.geometry.rings.map(r=>r.map(([x,y],i)=>`${i?'L':'M'}${((x-minX)/width*600).toFixed(1)},${((maxY-y)/width*600).toFixed(1)}`).join('')+'Z').join('')})).sort((a,b)=>a.name.localeCompare(b.name));
if (new Set(areas.map(a=>a.code)).size!==33 || areas.some(a=>!/^E090000\d\d$/.test(a.code))) throw new Error('Unexpected London borough codes');
await mkdir('data',{recursive:true});
await writeFile('data/london-boroughs.json', JSON.stringify({source, retrievedAt:new Date().toISOString(), sha256:createHash('sha256').update(raw).digest('hex'), licence:'Contains Ordnance Survey data © Crown copyright and database right. Open Government Licence v3.0.', description:'GLA official borough boundaries (2017); generalised to 90 metres for display. British National Grid, uniformly scaled.', width:600,height:Math.ceil(height/width*600),areas}));
console.log(`Saved ${areas.length} verified London borough boundaries.`);
