import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowDownRight, ArrowUpRight, Battery, Check, CheckCircle2, ChevronDown,
  CircleAlert, Clock3, Crosshair, Gauge, MapPin, Moon, Radio, RefreshCw,
  ShieldCheck, Sun, Zap, Activity, ArrowRight, X
} from 'lucide-react'

const API = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
const presets = [
  { id: 'DRV-SHORT', name: 'SHORT', label: '20 KM P90', trip: 20, vehicle: '2W' },
  { id: 'DRV-NORMAL', name: 'NORMAL', label: '40 KM P90', trip: 40, vehicle: '2W' },
  { id: 'DRV-LONG', name: 'LONG', label: '75 KM P90', trip: 75, vehicle: '2W Cargo' },
]
const money = n => Number(n || 0).toFixed(1)
const reveal = { hidden: { opacity: 0, y: 22 }, show: { opacity: 1, y: 0, transition: { duration: .55, ease: [.2, .7, .2, 1] } } }

function SectionHead({ number, eyebrow, title, detail }) {
  return <div className="section-head"><div className="section-index">{number} <span>/</span> {eyebrow}</div><div className="section-title-row"><h2>{title}</h2>{detail && <p>{detail}</p>}</div></div>
}
function Metric({ label, value, suffix, sub }) {
  return <div className="metric"><span className="micro">{label}</span><strong>{value}<small>{suffix}</small></strong><span className="metric-sub">{sub}</span></div>
}
function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('bs-theme') || 'dark')
  const [inventory, setInventory] = useState([])
  const [driver, setDriver] = useState(presets[1])
  const [driverId, setDriverId] = useState('DRV-NORMAL')
  const [vehicle, setVehicle] = useState('2W')
  const [trip, setTrip] = useState('40')
  const [stationId] = useState('ST-01')
  const [result, setResult] = useState(null)
  const [latency, setLatency] = useState(null)
  const [loading, setLoading] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [toast, setToast] = useState('')
  const [expanded, setExpanded] = useState('')
  const [handoverCount, setHandoverCount] = useState(0)
  const [alertCount, setAlertCount] = useState(0)
  const [lastAction, setLastAction] = useState('Awaiting first decision')
  const [scanState, setScanState] = useState(false)

  useEffect(() => { localStorage.setItem('bs-theme', theme); document.documentElement.dataset.theme = theme }, [theme])
  useEffect(() => { fetch(`${API}/api/inventory`).then(r => r.json()).then(d => setInventory(d.batteries || [])).catch(() => setToast('API unavailable — start the FastAPI server on port 8000.')) }, [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 3300)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    const nodes = document.querySelectorAll('.reveal')
    const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); io.unobserve(e.target) } }), { threshold: .12 })
    nodes.forEach(n => io.observe(n))
    return () => io.disconnect()
  }, [result])

  const selectPreset = p => {
    setDriver(p); setDriverId(p.id); setVehicle(p.vehicle); setTrip(String(p.trip)); setResult(null)
    document.getElementById('request')?.scrollIntoView({ behavior: 'smooth' })
  }
  async function getRecommendation(override = {}) {
    setLoading(true); setResult(null); setLatency(null)
    const body = { driver_id: override.driver_id || driverId, vehicle_type: override.vehicle_type || vehicle, trip_km: Number(override.trip_km || trip), station_id: stationId }
    const start = performance.now()
    try {
      const response = await fetch(`${API}/api/recommend`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!response.ok) throw new Error((await response.json()).detail || 'Recommendation failed')
      const data = await response.json()
      setLatency(Number((performance.now() - start).toFixed(1)))
      setResult(data); setLastAction(data.recommended ? `Recommendation ready · ${data.recommended.battery_id}` : 'Range gap detected · fallback required')
      setExpanded('')
      setTimeout(() => document.getElementById('decision')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120)
    } catch (e) { setToast(`Could not reach API: ${e.message}`) }
    finally { setLoading(false) }
  }
  async function simulateFallback() {
    setDriver(presets[2]); setDriverId('DRV-LONG'); setVehicle('2W Cargo'); setTrip('75')
    await getRecommendation({ driver_id: 'DRV-LONG', vehicle_type: '2W Cargo', trip_km: 75 })
  }
  async function confirmSwap() {
    if (!result?.recommended) return
    setConfirming(true)
    try {
      const r = await fetch(`${API}/api/confirm-swap`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ driver_id: result.driver_id, battery_id: result.recommended.battery_id }) })
      if (!r.ok) throw new Error('Handover could not be logged')
      const d = await r.json(); setHandoverCount(d.total_handovers); setToast(`Swap confirmed · ${result.recommended.battery_id} assigned to ${result.driver_id}`); setLastAction('Handover logged successfully')
    } catch (e) { setToast(e.message) } finally { setConfirming(false) }
  }
  async function alertOps() {
    if (!result?.fallback) return
    try {
      const r = await fetch(`${API}/api/ops-alert`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ driver_id: result.driver_id, station_id: stationId, required_range_km: result.required_range_km, best_available_range_km: result.fallback.best_available_range_km }) })
      if (!r.ok) throw new Error('Could not log ops alert')
      const d = await r.json(); setAlertCount(d.total_alerts); setToast('Range-gap alert sent to station operations.'); setLastAction('Operations alert logged')
    } catch (e) { setToast(e.message) }
  }
  const eligible = result?.candidates?.filter(c => c.eligible) || []
  const rejected = result?.candidates?.filter(c => !c.eligible) || []
  const recommendation = result?.recommended
  const fallback = result?.fallback

  return <div className="app-shell">
    <nav className="nav">
      <a className="brand" href="#top"><span className="brand-mark"><Battery size={19}/></span> BATTERY<span className="brand-light">SMART</span></a>
      <div className="nav-links"><a href="#how">THE ENGINE</a><a href="#request">CONSOLE</a><a href="#impact">IMPACT</a></div>
      <button className="theme-pull" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme"><span className="pull-line"/>{theme === 'dark' ? <Sun size={14}/> : <Moon size={14}/>}<span>PULL TO CHANGE THEME</span></button>
    </nav>

    <main id="top">
      <section className="hero">
        <div className="hero-grid">
          <motion.div initial="hidden" animate="show" variants={reveal} className="hero-copy">
            <div className="eyebrow"><span className="live-dot"/> TRACK 01 <span className="slash">/</span> SWAP INTELLIGENCE</div>
            <h1>RIGHT BATTERY.<br/><em>RIGHT DRIVER.</em></h1>
            <p className="hero-lede">A swap decision engine that gets every driver through their trip — and tells you why.</p>
            <div className="hero-actions"><a className="button button-primary" href="#request">OPEN DECISION CONSOLE <ArrowUpRight size={16}/></a><a className="button button-quiet" href="#fallback">SEE FALLBACK FLOW <ArrowDownRight size={16}/></a></div>
            <div className="hero-foot"><span className="mono">STATION-SIDE DECISION SYSTEM</span><span className="mono">26°50' N / 80°56' E</span></div>
          </motion.div>
          <motion.div className="hero-art" initial={{ opacity: 0, scale: .94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: .8, delay: .2 }}>
            <div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="orbit orbit-c"/>
            <div className="hero-battery"><Battery size={90} strokeWidth={1}/><span>SMART<br/>ENERGY</span></div>
            <div className="art-tag tag-top"><span className="live-dot"/> DECISION SYSTEM / ONLINE</div>
            <div className="art-tag tag-bottom"><span className="mono">01</span> — MATCHING RANGE TO ROUTE</div>
            <div className="art-cross cross-one">+</div><div className="art-cross cross-two">+</div>
          </motion.div>
        </div>
        <div className="hero-metrics">
          <Metric label="TRIP INTERRUPTION RATE" value="14" suffix="% → 3%" sub="SIMULATED REDUCTION"/>
          <Metric label="DECISION TIME" value="120" suffix="ms" sub="TARGET API LATENCY"/>
          <Metric label="BATTERY LIFE" value="+18" suffix="%" sub="PROJECTED IMPROVEMENT"/>
          <div className="metric-note"><span className="live-dot"/> LIVE DEMO ENVIRONMENT<br/><span className="mono">10 BATTERIES · 3 DRIVER PROFILES</span></div>
        </div>
      </section>

      <section className="intro-section reveal" id="how">
        <SectionHead number="01" eyebrow="WHAT THIS DOES" title={<>A BETTER SWAP<br/><span>STARTS BEFORE THE SWAP.</span></>} detail="The console checks real battery condition against the driver's expected route. It ranks every pack, explains the choice, and gives the operator a next step when the shelf can't cover the trip."/>
        <div className="principles">
          <div><span className="principle-no">01 / RANGE</span><h3>TRIP FIRST.</h3><p>Use the driver's P90 distance with a 20% safety buffer. A battery must clear an additional 10% eligibility reserve.</p></div>
          <div><span className="principle-no">02 / HEALTH</span><h3>HEALTHY MATCH.</h3><p>Among eligible packs, prioritise state of health. Use cycle life as the tie-breaker to manage inventory intelligently.</p></div>
          <div><span className="principle-no">03 / FALLBACK</span><h3>NO DEAD ENDS.</h3><p>If no pack qualifies, route the driver to a nearby station, suggest a split trip, or alert operations.</p></div>
        </div>
      </section>

      <section className="console-section" id="request">
        <SectionHead number="02" eyebrow="SWAP REQUEST ENTRY" title={<>GIVE US THE<br/><span>TRIP. WE'LL FIND THE PACK.</span></>} detail="Choose a driver profile or enter a custom P90 estimate. The recommendation is calculated by the FastAPI service using the current station inventory."/>
        <div className="request-layout reveal">
          <div className="request-form panel">
            <div className="panel-top"><span className="micro">01 — DRIVER INPUT</span><span className="status"><span className="live-dot"/> READY</span></div>
            <label className="field-label">DRIVER ID</label>
            <div className="input-with-action"><input value={driverId} onChange={e => { setDriverId(e.target.value); setResult(null) }} placeholder="e.g. DRV-1048"/><button onClick={() => { setScanState(true); setTimeout(() => setScanState(false), 1200); setToast('Driver ID scanned · DRV-NORMAL'); setDriverId('DRV-NORMAL'); setTrip('40') }}><Crosshair size={15}/> {scanState ? 'SCANNING' : 'SCAN'}</button></div>
            <label className="field-label">DRIVER PROFILE / P90 TRIP DISTANCE</label>
            <div className="preset-row">{presets.map(p => <button key={p.id} className={`preset ${driverId === p.id ? 'selected' : ''}`} onClick={() => { setDriver(p); setDriverId(p.id); setTrip(String(p.trip)); setVehicle(p.vehicle); setResult(null) }}><strong>{p.name}</strong><span>{p.label}</span></button>)}</div>
            <div className="field-grid"><div><label className="field-label">VEHICLE TYPE</label><select value={vehicle} onChange={e => setVehicle(e.target.value)}><option>2W</option><option>2W Cargo</option><option>3W</option></select></div><div><label className="field-label">P90 TRIP (KM)</label><input type="number" min="1" max="300" value={trip} onChange={e => setTrip(e.target.value)}/></div></div>
            <div className="hint"><ShieldCheck size={15}/> Required range = P90 distance × 1.2 safety buffer.</div>
            <button className="button button-primary full" disabled={loading || !driverId || Number(trip) <= 0} onClick={() => getRecommendation()}>{loading ? <><RefreshCw className="spin" size={16}/> CALCULATING...</> : <>GET RECOMMENDATION <ArrowUpRight size={16}/></>}</button>
          </div>
          <div className="inventory-panel panel">
            <div className="panel-top"><span className="micro">02 — STATION INVENTORY</span><span className="inventory-count">{inventory.length.toString().padStart(2, '0')} PACKS</span></div>
            <div className="inventory-head"><span>BATTERY ID</span><span>SOC</span><span>SOH</span><span>CYCLES</span></div>
            <div className="inventory-list">{inventory.map(b => <div className="inventory-row" key={b.id}><strong>{b.id}</strong><span>{b.soc}%</span><span className={b.soh >= 85 ? 'good-text' : b.soh < 65 ? 'bad-text' : ''}>{b.soh}%</span><span>{b.cycles.toLocaleString()}</span></div>)}</div>
            <div className="inventory-foot"><span><i className="legend-dot green"/> HIGH HEALTH</span><span><i className="legend-dot amber"/> MID / LOW HEALTH</span><span className="mono">ST-01 / LKO</span></div>
          </div>
        </div>
      </section>

      <section className="decision-section" id="decision">
        <SectionHead number="03" eyebrow="DECISION CONSOLE" title={<>THE RIGHT PACK.<br/><span>WITH RECEIPTS.</span></>} detail="Every battery is evaluated. The top eligible match is surfaced with its range margin and a plain-language explanation."/>
        {!result ? <div className="empty-state"><div className="empty-icon"><Activity size={26}/></div><span className="micro">AWAITING DRIVER REQUEST</span><p>Run a recommendation to populate the decision console.</p><button className="text-button" onClick={() => getRecommendation()}>RUN NORMAL 48 KM DEMO <ArrowUpRight size={14}/></button></div> :
          <div className="decision-grid reveal">
            <div className="demand-card panel">
              <div className="panel-top"><span className="micro">A / DRIVER DEMAND</span><span className="mini-chip">{result.vehicle_type}</span></div>
              <div className="demand-number">{result.required_range_km}<small>KM</small></div><div className="micro">REQUIRED RANGE</div>
              <div className="demand-rule"><div><span>P90 TRIP DISTANCE</span><strong>{result.p90_trip_km} km</strong></div><div><span>SAFETY BUFFER</span><strong>+{result.safety_buffer_percent}%</strong></div><div><span>TRIP TYPE</span><strong>{result.trip_type}</strong></div><div><span>ELIGIBILITY FLOOR</span><strong>{money(result.eligibility_threshold_km)} km</strong></div></div>
              <div className="formula-note"><span className="micro">DEMAND FORMULA</span><strong>{result.p90_trip_km} × 1.2 = {result.required_range_km} km</strong></div>
            </div>
            <div className="candidate-panel panel">
              <div className="panel-top"><span className="micro">B / BATTERY CANDIDATES</span><span className="mini-chip">{eligible.length} ELIGIBLE</span></div>
              <div className="candidate-list">{result.candidates.map((c, i) => <div className={`candidate ${c.eligible ? 'candidate-eligible' : 'candidate-rejected'}`} key={c.id}>
                <button className="candidate-main" onClick={() => setExpanded(expanded === c.id ? '' : c.id)}>
                  <span className="candidate-rank">{String(i + 1).padStart(2, '0')}</span><span className="candidate-id">{c.id}<small>{c.soh}% SOH · {c.cycles} CYCLES</small></span>
                  <span className="candidate-range">{money(c.estimated_range_km)}<small>KM EST.</small></span>
                  <span className={`eligibility ${c.eligible ? 'is-eligible' : 'is-rejected'}`}>{c.eligible ? 'ELIGIBLE' : 'REJECT'}</span><ChevronDown size={15} className={expanded === c.id ? 'chev-up' : ''}/>
                </button>
                <AnimatePresence>{expanded === c.id && <motion.div className="candidate-detail" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}><div><span>SOC</span><strong>{c.soc}%</strong></div><div><span>AGE FACTOR</span><strong>{c.age_factor}</strong></div><div><span>RANGE MARGIN</span><strong>{money(c.margin_km)} km</strong></div><div><span>SCORE</span><strong>{c.score}</strong></div><div className="score-bar"><span style={{ width: `${Math.min(100, c.score)}%` }}/></div><p>{c.eligible ? 'Clears the 10% eligibility reserve.' : c.rejection_reason}</p></motion.div>}</AnimatePresence>
              </div>)}</div>
              <div className="candidate-legend"><span><i className="legend-dot green"/> ELIGIBLE</span><span><i className="legend-dot red"/> BELOW THRESHOLD</span><span>SELECT A ROW FOR SCORE DETAIL</span></div>
            </div>
            <div className="recommend-panel panel">
              <div className="panel-top"><span className="micro">C / FINAL DECISION</span>{recommendation ? <span className="status status-good"><CheckCircle2 size={13}/> MATCH FOUND</span> : <span className="status status-warn"><CircleAlert size={13}/> NO MATCH</span>}</div>
              {recommendation ? <>
                <div className="recommend-id">{recommendation.battery_id}</div><span className="micro">ASSIGNED BATTERY</span>
                <div className="range-compare"><strong>{money(recommendation.estimated_range_km)} km</strong><span>≥</span><strong>{result.required_range_km} km</strong></div><div className="range-labels"><span>ESTIMATED RANGE</span><span>REQUIRED RANGE</span></div>
                <div className="recommend-stats"><div><span>STATE OF HEALTH</span><strong>{recommendation.soh}%</strong></div><div><span>CYCLES REMAINING</span><strong>{recommendation.cycles_remaining.toLocaleString()}</strong></div><div><span>RANGE MARGIN</span><strong className="good-text">+{money(recommendation.margin_km)} km</strong></div></div>
                <div className="explanation"><span className="micro"><ShieldCheck size={13}/> WHY THIS BATTERY</span><p>{recommendation.explanation}</p></div>
                <button className="button button-primary full" onClick={confirmSwap} disabled={confirming}>{confirming ? 'LOGGING HANDOVER...' : <>CONFIRM SWAP <Check size={16}/></>}</button>
              </> : <div className="fallback-summary"><div className="fallback-symbol"><CircleAlert size={26}/></div><h3>NO SUITABLE<br/>BATTERY FOUND.</h3><p>No battery meets the {result.required_range_km} km range requirement. Recommended alternatives below.</p><a href="#fallback" className="button button-danger full">OPEN FALLBACK FLOW <ArrowDownRight size={15}/></a></div>}
            </div>
          </div>}
        {result && <div className="decision-bottom"><div className="latency-readout"><Clock3 size={16}/><span>DECISION LATENCY</span><strong>{latency ?? result.latency_ms} ms</strong><small>CLIENT MEASURED / API ROUND TRIP</small></div><div className="decision-bottom-right"><span className="mono">{result.candidates.length} BATTERIES EVALUATED</span>{recommendation ? <span className="success-inline"><CheckCircle2 size={14}/> READY FOR HANDOVER</span> : <button className="text-button" onClick={alertOps}>ALERT OPS <ArrowUpRight size={14}/></button>}</div></div>}
      </section>

      <section className="fallback-section" id="fallback">
        <SectionHead number="04" eyebrow="FALLBACK FLOW" title={<>WHEN THE ANSWER<br/><span>ISN'T ON THIS SHELF.</span></>} detail="A no-match result should never leave a driver stranded. The engine gives the station team three concrete paths forward."/>
        <div className="fallback-trigger"><div><span className="micro">DEMO SCENARIO / LONG-TRIP DRIVER</span><h3>75 KM P90. WEAK INVENTORY.</h3><p>Simulate a long trip against the current shelf and watch the fallback options appear.</p></div><button className="button button-danger" onClick={simulateFallback} disabled={loading}>{loading ? 'SIMULATING...' : <>SIMULATE FALLBACK SCENARIO <ArrowUpRight size={16}/></>}</button></div>
        {fallback ? <div className="fallback-live reveal"><div className="fallback-alert"><CircleAlert size={19}/><div><strong>RANGE GAP DETECTED</strong><span>No battery meets {result.required_range_km} km range requirement. Recommended alternatives below.</span></div></div><div className="fallback-options">
          <div className="fallback-option"><span className="option-number">01 / REROUTE</span><MapPin size={21}/><h3>NEAREST SUITABLE STATION</h3><strong className="option-value">{fallback.options[0].name}</strong><p>{fallback.options[0].distance_km} km away · best battery range {fallback.options[0].best_battery_range_km} km.</p><span className="option-tag">SUITABLE PACK REPORTED</span></div>
          <div className="fallback-option"><span className="option-number">02 / SPLIT</span><ArrowRight size={21}/><h3>SPLIT THE TRIP</h3><strong className="option-value">{fallback.best_available_battery_id}</strong><p>Use the strongest local pack for a {fallback.best_available_range_km} km first leg, then swap at a suitable station.</p><span className="option-tag">TWO-LEG JOURNEY</span></div>
          <div className="fallback-option"><span className="option-number">03 / ESCALATE</span><Radio size={21}/><h3>ALERT OPERATIONS</h3><strong className="option-value">RANGE-GAP ALERT</strong><p>Notify the station team with the required range, best available range and calculated gap.</p><button className="button button-danger full" onClick={alertOps}>ALERT OPS <ArrowUpRight size={15}/></button></div>
        </div></div> : <div className="fallback-placeholder"><span className="micro">FALLBACK OPTIONS WILL APPEAR HERE</span><p>Run the long-trip scenario above to activate the three recovery paths.</p></div>}
      </section>

      <section className="impact-section" id="impact">
        <SectionHead number="05" eyebrow="METRICS / IMPACT" title={<>LESS GUESSWORK.<br/><span>MORE TRIPS COMPLETED.</span></>} detail="Illustrative before-and-after impact from the proposed decision workflow. Swap time is measured from request to recommendation; physical swap duration is not included."/>
        <div className="impact-grid reveal">
          <div className="impact-chart panel"><div className="panel-top"><span className="micro">SIMULATED PERFORMANCE</span><span className="mini-chip">500 SWAP EVENTS</span></div>
            {[{name:'TRIP INTERRUPTION',before:14,after:3,unit:'%',max:16},{name:'AVERAGE CYCLE LIFE',before:1800,after:2124,unit:' CYCLES',max:2400},{name:'DECISION TIME',before:120,after:120,unit:' ms',max:150}].map((m,i)=><div className="bar-group" key={m.name}><div className="bar-label"><strong>{m.name}</strong><span>{m.before.toLocaleString()}{m.unit} <ArrowRight size={12}/> <b>{m.after.toLocaleString()}{m.unit}</b></span></div><div className="bar-track"><span className="bar-before" style={{ width: `${m.before/m.max*100}%` }}/></div><div className="bar-track"><span className="bar-after" style={{ width: `${m.after/m.max*100}%` }}/></div><div className="bar-legend"><span>BEFORE</span><span>AFTER</span></div></div>)}
            <div className="impact-foot"><span><i className="legend-dot muted"/> BEFORE</span><span><i className="legend-dot green"/> AFTER</span><span className="mono">ILLUSTRATIVE MODEL</span></div>
          </div>
          <div className="impact-aside"><div className="impact-stat"><span className="micro">LIVE DEMO HANDOVERS</span><strong>{String(handoverCount).padStart(2,'0')}</strong><p>Confirmed swaps logged in this session.</p></div><div className="impact-stat"><span className="micro">OPS ALERTS LOGGED</span><strong>{String(alertCount).padStart(2,'0')}</strong><p>Range-gap alerts sent to the station operations queue.</p></div><div className="last-action"><span className="micro">LATEST SYSTEM EVENT</span><p>{lastAction}</p></div></div>
        </div>
        <p className="fine-print">* Simulated from 500 swap events. Cycle-life and interruption improvements are illustrative assumptions for the hackathon prototype, not validated field results.</p>
      </section>

      <section className="logic-section reveal"><div className="logic-top"><span className="section-index">06 <span>/</span> TRANSPARENT LOGIC</span><span className="micro">NO BLACK BOX DECISIONS</span></div><div className="logic-grid"><div><h2>THE MATH<br/><em>IS THE PRODUCT.</em></h2><p>Every estimate is reproducible from the inventory snapshot. The API returns its formulas alongside the result so station staff can inspect the decision.</p></div><div className="formula-stack"><div><span>01 / RANGE ESTIMATE</span><code>rated_range × SOC × SOH × age_factor</code></div><div><span>02 / AGE FACTOR</span><code>max(0.7, 1 − cycles / 2500)</code></div><div><span>03 / ELIGIBILITY</span><code>estimated_range ≥ required_range × 1.1</code></div><div><span>04 / RANKING</span><code>SOH ↓, then cycles_remaining ↑</code></div></div></div></section>
    </main>

    <footer><a className="brand" href="#top"><span className="brand-mark"><Battery size={19}/></span> BATTERY<span className="brand-light">SMART</span></a><div className="footer-center">BUILT FOR BATTERY SMART HACKATHON <span>/</span> TRACK 1</div><div className="footer-team">TEAM <span>[YOUR TEAM NAME]</span></div><a href="#top" className="back-top">BACK TO TOP ↑</a></footer>
    <AnimatePresence>{toast && <motion.div className="toast" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 15 }}><CheckCircle2 size={17}/>{toast}<button onClick={() => setToast('')}><X size={15}/></button></motion.div>}</AnimatePresence>
  </div>
}
export default App
