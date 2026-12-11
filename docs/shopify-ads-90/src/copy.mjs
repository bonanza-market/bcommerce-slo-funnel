import {ANGLES,OFFER,DESC,ORDER} from './angles.mjs'; import {FMT} from './render.mjs';
export const ADS=[]; let n=0;
for(const [f,[data,,label]] of Object.entries(FMT)) for(const k of ORDER){ n++; const c=data[k], a=ANGLES[k];
 ADS.push({id:`${f}-${k}`, n, fmt:f, fmtLabel:label, angle:a.name, text:`${c.o}\n\n${a.b}\n\n${OFFER}`, headline:a.h, desc:DESC}); }
