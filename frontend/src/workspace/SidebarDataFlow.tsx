import { useEffect, useId, useState } from 'react'
import { Database, FileSpreadsheet, Pause, Play, Table2 } from 'lucide-react'
import { BrandMark } from './Brand'
import './sidebarDataFlow.css'

const routes = [
  'M43 24H66Q75 24 75 33V43Q75 50 82 50H104V74',
  'M165 24H142Q133 24 133 33V43Q133 50 126 50H104V74',
  'M24 74H104',
  'M184 74H104',
  'M43 124H66Q75 124 75 115V105Q75 98 82 98H104V74',
  'M165 124H142Q133 124 133 115V105Q133 98 126 98H104V74',
]

export default function SidebarDataFlow() {
  const glow = useId()
  const [paused, setPaused] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  useEffect(() => {
    const visibility = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [])
  const label = paused ? 'Tiếp tục chuyển động minh họa' : 'Tạm dừng chuyển động minh họa'
  return <div className="dg-flow-space">
    <div className="dg-flow" data-paused={paused || hidden}>
      <svg aria-hidden="true" focusable="false" viewBox="0 0 208 148" fill="none">
        <defs>
          <radialGradient id={glow}>
            <stop stopColor="currentColor" stopOpacity=".26"/>
            <stop offset="1" stopColor="currentColor" stopOpacity="0"/>
          </radialGradient>
        </defs>
        <circle className="dg-flow-halo" cx="104" cy="74" r="58" fill={`url(#${glow})`}/>
        <g stroke="var(--flow-track)" strokeWidth="1.3">
          {routes.map(d => <path d={d} key={d}/>)}
          <path strokeDasharray="2 5" d="M43 24H24V124H43M165 24H184V124H165"/>
        </g>
        <g className="dg-flow-packets" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
          {[0,3,4].map(i => <path key={i} pathLength="100" d={routes[i]}/>)}
        </g>
        {[{x:43,y:24,Icon:Database}, {x:165,y:24,Icon:Table2}, {x:43,y:124,Icon:FileSpreadsheet}].map(({x,y,Icon}) =>
          <g key={x+'-'+y} transform={`translate(${x} ${y})`}>
            <rect x="-14" y="-14" width="28" height="28" rx="8" fill="var(--dg-nav)" stroke="var(--flow-track)"/>
            <Icon x="-8" y="-8" width="16" height="16" strokeWidth="1.6"/>
          </g>)}
        {[[24,74],[184,74],[165,124]].map(([x,y]) => <g key={x}>
          <circle cx={x} cy={y} r="6" fill="var(--dg-nav)" stroke="var(--flow-track)"/>
          <circle cx={x} cy={y} r="2.5" fill="currentColor"/>
        </g>)}
        <circle cx="104" cy="74" r="34" stroke="currentColor" strokeOpacity=".24" strokeDasharray="2 5"/>
        <circle cx="104" cy="74" r="27" stroke="currentColor" strokeOpacity=".45" fill="var(--dg-nav)"/>
        <g transform="translate(87 55)"><BrandMark width={34} height={38}/></g>
      </svg>
      <button type="button" aria-label={label} title={label} onClick={() => setPaused(value => !value)}>
        {paused ? <Play size={14}/> : <Pause size={14}/>}
      </button>
    </div>
  </div>
}
