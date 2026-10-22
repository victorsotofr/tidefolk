import { useEffect,useRef,useState } from 'react';
import type { Spot } from './types.ts';
interface Props { spots:Spot[]; selected:string|null; onSelect:(id:string)=>void }
export default function SpotMap({spots,selected,onSelect}:Props) {
  const host=useRef<HTMLDivElement>(null),[failed,setFailed]=useState(false);
  useEffect(()=>{
    let disposed=false; let cleanup=()=>{};
    import('leaflet').then(({default:L})=>{
      if(disposed||!host.current) return;
      const map=L.map(host.current,{scrollWheelZoom:false}).setView([38,-4],3);
      const layer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:17,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
      let errors=0; layer.on('tileerror',()=>{ if(++errors>=3&&!disposed) setFailed(true); });
      for(const spot of spots) {
        const marker=L.marker([spot.lat,spot.lon],{icon:L.divIcon({className:'spot-pin',html:`<span class="${spot.id===selected?'active':''}">●</span>`,iconSize:[32,32],iconAnchor:[16,16]})}).addTo(map);
        marker.bindTooltip(spot.name,{direction:'top'}); marker.on('click',()=>onSelect(spot.id));
      }
      if(spots.length===1) map.setView([spots[0].lat,spots[0].lon],11);
      else if(spots.length) map.fitBounds(spots.map(s=>[s.lat,s.lon] as [number,number]),{padding:[45,45],maxZoom:10});
      const observer=new ResizeObserver(()=>map.invalidateSize()); observer.observe(host.current);
      cleanup=()=>{observer.disconnect();map.remove();};
    }).catch(()=>{if(!disposed)setFailed(true);});
    return ()=>{disposed=true;cleanup();};
  },[spots,selected,onSelect]);
  return <div className="map-shell"><div ref={host} className="map-canvas" aria-label="Map of curated spots"/>{failed&&<div className="map-fallback"><strong>Map unavailable</strong><p>Your spot list still works. Tiles require an internet connection.</p></div>}<div className="map-legend"><span className="legend-dot"/> Curated pilot spots <span>•</span> Local rules provisional</div></div>;
}
