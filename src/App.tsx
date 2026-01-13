import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { 
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, writeBatch,
  onSnapshot, query, where, getDocs, serverTimestamp, orderBy 
} from 'firebase/firestore';
import { 
  Anchor, Utensils, Moon, WifiOff, Dumbbell, Trophy, ClipboardList, Ship, 
  Navigation, Save, LogOut, Medal, LifeBuoy, Pencil, X, Calendar, Trash2, 
  UserMinus, AlertTriangle, TrendingUp, Download, Flame, Map, Ghost, Activity, 
  Lightbulb, Share2, CheckCircle2, QrCode, MessageCircle, Copy
} from 'lucide-react';

// ==================================================================
// 🔴 ZONA DE CONFIGURACIÓN (¡SUSTITUYE ESTO O NO FUNCIONARÁ!)
// Copia esto de tu consola de Firebase (Paso 1, punto 6)
// ==================================================================
const firebaseConfig = {
  apiKey: "AIzaSyD9E7bzxEWMN-2ULxd2xOx8UQZ9AU60Gtw",
  authDomain: "salud-por-puntos.firebaseapp.com",
  projectId: "salud-por-puntos",
  storageBucket: "salud-por-puntos.firebasestorage.app",
  messagingSenderId: "721339504544",
  appId: "1:721339504544:web:e92369209784efa94af6c5",
  measurementId: "G-PFWB8SVKFN"
};
// ==================================================================

// Inicialización
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = 'flota-salud-v1'; // Nombre interno de la base de datos

// --- TIPOS Y LÓGICA ---
type LogEntry = {
  id: string; userId: string; userName: string;
  nutrition: number; rest: number; disconnection: number; exercise: number;
  dailyAverage: number; timestamp: any;
};

type NavigatorStats = {
  userName: string; entriesCount: number; average: number;
  nutritionAvg: number; restAvg: number; disconnectionAvg: number; exerciseAvg: number;
  currentStreak: number;
};

// Helpers
const formatDate = (timestamp: any) => {
  if (!timestamp) return '';
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
};

const getDayKey = (timestamp: any) => {
  if (!timestamp) return '';
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toISOString().split('T')[0];
};

const calculateStreak = (logs: LogEntry[]) => {
  if (!logs || logs.length === 0) return 0;
  const sortedLogs = [...logs].sort((a, b) => (b.timestamp?.toDate?.() || 0) - (a.timestamp?.toDate?.() || 0));
  const uniqueDays = new Set();
  sortedLogs.forEach(log => uniqueDays.add(getDayKey(log.timestamp)));
  const days = Array.from(uniqueDays).sort().reverse() as string[];
  if (days.length === 0) return 0;
  
  const today = new Date().toISOString().split('T')[0];
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
  
  if (days[0] !== today && days[0] !== yesterday) return 0;

  let streak = 1;
  for (let i = 0; i < days.length - 1; i++) {
    const current = new Date(days[i]);
    const prev = new Date(days[i+1]);
    const diffTime = Math.abs(current.getTime() - prev.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 
    if (diffDays === 1) streak++; else break;
  }
  return streak;
};

// Datos estáticos
const RUBRIC_DATA = [
  { category: 'Alimentación', icon: <Utensils size={20} />, color: 'text-green-600', bg: 'bg-green-100', type: 'invisible', low: "Ultraprocesados, alcohol.", high: "Comida real, hidratación." },
  { category: 'Descanso', icon: <Moon size={20} />, color: 'text-indigo-600', bg: 'bg-indigo-100', type: 'invisible', low: "Sueño interrumpido, pantallas.", high: "7-8h reparadoras." },
  { category: 'Desconexión', icon: <WifiOff size={20} />, color: 'text-purple-600', bg: 'bg-purple-100', type: 'invisible', low: "Estrés, multitasking.", high: "Tiempo para ti, calma." },
  { category: 'Ejercicio', icon: <Dumbbell size={20} />, color: 'text-orange-600', bg: 'bg-orange-100', type: 'real', low: "Sedentarismo.", high: "Entrenamiento intenso." }
];

const ADVICE_DATABASE: Record<string, { low: string, mid: string, high: string }> = {
  'Alimentación': { low: "Reduce procesados.", mid: "Añade más verdura.", high: "¡Excelente combustible!" },
  'Descanso': { low: "Deja pantallas antes de dormir.", mid: "Acuéstate 15 min antes.", high: "¡Sueño de campeón!" },
  'Desconexión': { low: "Respira 5 min.", mid: "Busca 20 min para ti.", high: "Gran gestión mental." },
  'Ejercicio': { low: "Camina 20 min.", mid: "Sube la intensidad.", high: "¡Máquina! Estira bien." }
};

// --- COMPONENTE PRINCIPAL ---
export default function App() {
  const [user, setUser] = useState<any>(null);
  const [navigatorName, setNavigatorName] = useState<string>('');
  const [hasJoined, setHasJoined] = useState(false);
  const [activeTab, setActiveTab] = useState<'log'|'stats'|'leaderboard'|'rubric'>('log');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [logToDelete, setLogToDelete] = useState<string | null>(null);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [inputs, setInputs] = useState({ nutrition: 5, rest: 5, disconnection: 5, exercise: 5 });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    signInAnonymously(auth).catch(console.error);
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      const name = localStorage.getItem(`navigator_name_${appId}`);
      if (name) { setNavigatorName(name); setHasJoined(true); }
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'logs'), orderBy('timestamp', 'desc'));
    const unsub = onSnapshot(q, (snap) => {
      const d: LogEntry[] = [];
      snap.forEach((doc) => d.push({ id: doc.id, ...doc.data() } as LogEntry));
      setLogs(d);
      setLoading(false);
    }, (err) => { console.error(err); setLoading(false); });
    return () => unsub();
  }, [user]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (navigatorName.trim().length > 0) {
      localStorage.setItem(`navigator_name_${appId}`, navigatorName);
      setHasJoined(true);
    }
  };

  const handleEditClick = (log: LogEntry) => {
    setInputs({ nutrition: log.nutrition, rest: log.rest, disconnection: log.disconnection, exercise: log.exercise });
    setEditingId(log.id);
    setActiveTab('log');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitLog = async () => {
    if (!user || !hasJoined) return;
    const dailyAverage = (inputs.nutrition + inputs.rest + inputs.disconnection + inputs.exercise) / 4;
    const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'logs');
    if (editingId) {
      await updateDoc(doc(colRef, editingId), { ...inputs, dailyAverage });
      setEditingId(null);
    } else {
      await addDoc(colRef, { userId: user.uid, userName: navigatorName, ...inputs, dailyAverage, timestamp: serverTimestamp() });
    }
    setInputs({ nutrition: 5, rest: 5, disconnection: 5, exercise: 5 });
    if (!editingId) setActiveTab('stats');
  };

  const handleLogout = () => { localStorage.removeItem(`navigator_name_${appId}`); setNavigatorName(''); setHasJoined(false); };
  
  const handleLeaveFleet = async () => {
    if(!user) return;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'logs'), where("userId", "==", user.uid));
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    snap.forEach(d => batch.delete(d.ref));
    await batch.commit();
    handleLogout();
    setShowLeaveModal(false);
  };

  const handleCopyLink = async () => {
    const url = window.location.href;
    try { await navigator.clipboard.writeText(url); setToastMessage("¡Enlace copiado!"); } 
    catch (err) { setToastMessage("Copia la URL manualmente."); }
    setTimeout(() => setToastMessage(null), 3000);
  };

  const downloadCSV = () => {
    const d = logs.filter(l => l.userId === user.uid);
    if (!d.length) return;
    let csv = "Fecha,Ali,Des,Dcx,Eje,Media\n";
    d.forEach(r => csv += `"${r.timestamp?.toDate ? r.timestamp.toDate().toLocaleDateString() : ''}",${r.nutrition},${r.rest},${r.disconnection},${r.exercise},${r.dailyAverage}\n`);
    const link = document.createElement("a");
    link.href = encodeURI("data:text/csv;charset=utf-8," + csv);
    link.download = `bitacora_${navigatorName}.csv`;
    link.click();
  };

  const myLogs = useMemo(() => logs.filter(l => user && l.userId === user.uid), [logs, user]);
  const myStreak = useMemo(() => calculateStreak(myLogs), [myLogs]);
  
  const myAverages = useMemo(() => {
    if (myLogs.length === 0) return null;
    const totals = myLogs.reduce((acc, log) => ({ n: acc.n + log.nutrition, r: acc.r + log.rest, d: acc.d + log.disconnection, e: acc.e + log.exercise }), { n:0, r:0, d:0, e:0 });
    return { 'Alimentación': totals.n/myLogs.length, 'Descanso': totals.r/myLogs.length, 'Desconexión': totals.d/myLogs.length, 'Ejercicio': totals.e/myLogs.length };
  }, [myLogs]);

  const stats = useMemo(() => {
    const userMap: Record<string, NavigatorStats> = {};
    const fleetT = { n: 0, r: 0, d: 0, e: 0 };
    let totalEntries = 0;
    const grouped = logs.reduce((acc: any, log) => {
      if(!acc[log.userId]) acc[log.userId] = [];
      acc[log.userId].push(log);
      fleetT.n += log.nutrition; fleetT.r += log.rest; fleetT.d += log.disconnection; fleetT.e += log.exercise;
      totalEntries++;
      return acc;
    }, {});

    Object.keys(grouped).forEach(uid => {
      const uLogs = grouped[uid];
      const tScore = uLogs.reduce((acc:number, l:LogEntry) => acc + l.dailyAverage, 0);
      const totals = uLogs.reduce((acc:any, l:LogEntry) => ({ n: acc.n+l.nutrition, r: acc.r+l.rest, d: acc.d+l.disconnection, e: acc.e+l.exercise }), { n:0,r:0,d:0,e:0 });
      userMap[uLogs[0].userName] = {
        userName: uLogs[0].userName, entriesCount: uLogs.length, average: tScore/uLogs.length,
        nutritionAvg: totals.n/uLogs.length, restAvg: totals.r/uLogs.length, disconnectionAvg: totals.d/uLogs.length, exerciseAvg: totals.e/uLogs.length,
        currentStreak: calculateStreak(uLogs)
      };
    });

    const fleetAvg = totalEntries > 0 ? { nutrition: fleetT.n/totalEntries, rest: fleetT.r/totalEntries, disconnection: fleetT.d/totalEntries, exercise: fleetT.e/totalEntries } : { nutrition:0,rest:0,disconnection:0,exercise:0 };
    return { leaderboard: Object.values(userMap).sort((a,b)=>b.average - a.average), fleetAvg, totalEntries };
  }, [logs]);

  const getSeaAssessment = (stat: NavigatorStats) => {
    const isGood = stat.average >= 7;
    const cats = [{ n: 'Alimentación', v: stat.nutritionAvg }, { n: 'Descanso', v: stat.restAvg }, { n: 'Desconexión', v: stat.disconnectionAvg }, { n: 'Ejercicio', v: stat.exerciseAvg }].sort((a,b)=>b.v-a.v);
    return { 
      statusTitle: isGood ? "Capitán Pro" : "A reparar", 
      icon: isGood ? <Medal className="text-yellow-500" size={20} /> : <LifeBuoy className="text-red-500" size={20} />,
      message: isGood ? `Bien en ${cats[0].n}.` : `Ojo con ${cats[3].n}.`,
      isGood 
    };
  };

  if (loading) return <div className="min-h-screen bg-blue-900 flex items-center justify-center text-white"><div className="animate-spin mr-3"><Anchor /></div></div>;

  if (!hasJoined) {
    return (
       <div className="min-h-screen bg-gradient-to-b from-sky-900 to-blue-800 flex items-center justify-center p-4">
        <div className="bg-white/10 backdrop-blur-md p-8 rounded-2xl shadow-2xl max-w-md w-full border border-white/20">
          <div className="flex justify-center mb-6 text-sky-200"><Ship size={64} /></div>
          <h1 className="text-2xl font-bold text-center text-white mb-2 uppercase tracking-wide">Navegando en la Salud</h1>
          <form onSubmit={handleJoin} className="space-y-4 mt-6">
            <input type="text" required className="w-full px-4 py-3 rounded-lg bg-blue-950/50 border border-blue-400/30 text-white placeholder-blue-400" placeholder="Nombre del Capitán" value={navigatorName} onChange={(e) => setNavigatorName(e.target.value)} />
            <button type="submit" className="w-full bg-sky-500 hover:bg-sky-400 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2"><Anchor size={20} /> Unirse</button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans pb-24 md:pb-0 relative">
      {toastMessage && <div className="fixed bottom-24 md:bottom-10 left-1/2 -translate-x-1/2 bg-slate-800 text-white px-6 py-3 rounded-full shadow-2xl z-[70] flex items-center gap-3 animate-bounce"><CheckCircle2 size={20} className="text-green-400" /><span>{toastMessage}</span></div>}
      
      {showShareModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl relative">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-bold text-slate-800 flex items-center gap-2"><Share2 size={24} className="text-sky-600"/> Compartir Flota</h3>
              <button onClick={() => setShowShareModal(false)} className="p-2 hover:bg-slate-100 rounded-full"><X size={24} className="text-slate-500" /></button>
            </div>
            <div className="space-y-4">
              <a href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`¡Únete a mi flota en Navegando en la Salud! ⚓️\n${window.location.href}`)}`} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-3 w-full bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold py-4 rounded-xl shadow-md transition-transform active:scale-95"><MessageCircle size={24} /> Enviar por WhatsApp</a>
              <div className="bg-slate-50 p-6 rounded-xl border border-slate-100 flex flex-col items-center justify-center"><p className="text-xs text-slate-500 mb-4 font-bold uppercase flex items-center gap-2"><QrCode size={14}/> Escanear con el móvil</p><div className="bg-white p-2 rounded-lg shadow-sm"><img src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(window.location.href)}`} alt="QR" className="w-48 h-48 mix-blend-multiply" /></div></div>
              <div><label className="text-xs text-slate-400 font-bold uppercase mb-2 block ml-1">Enlace directo</label><div className="flex items-center gap-2 bg-slate-100 p-2 rounded-xl border border-slate-200"><div className="text-xs text-slate-500 truncate flex-1 font-mono pl-2 select-all">{window.location.href}</div><button onClick={handleCopyLink} className="p-2 bg-white rounded-lg shadow-sm hover:text-sky-600"><Copy size={18} /></button></div></div>
            </div>
          </div>
        </div>
      )}

      {logToDelete && <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl"><h3 className="text-lg font-bold text-slate-800 mb-2">¿Borrar entrada?</h3><div className="flex gap-3 mt-4"><button onClick={()=>setLogToDelete(null)} className="flex-1 py-3 text-slate-600 font-medium hover:bg-slate-100 rounded-lg">Cancelar</button><button onClick={async()=>{await deleteDoc(doc(db,'artifacts',appId,'public','data','logs',logToDelete));setLogToDelete(null)}} className="flex-1 py-3 bg-red-500 hover:bg-red-600 text-white font-bold rounded-lg">Borrar</button></div></div></div>}
      
      {showLeaveModal && <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"><div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl border-2 border-red-100"><div className="flex justify-center mb-4 text-red-500"><AlertTriangle size={48} /></div><h3 className="text-xl font-bold text-center text-slate-800 mb-2">¿Abandonar la Flota?</h3><div className="flex flex-col gap-3 mt-4"><button onClick={handleLeaveFleet} className="w-full py-3 bg-red-500 hover:bg-red-600 text-white font-bold rounded-lg">Sí, borrar todo y salir</button><button onClick={()=>setShowLeaveModal(false)} className="w-full py-3 text-slate-600 font-medium hover:bg-slate-100 rounded-lg">Cancelar</button></div></div></div>}

      <header className="bg-sky-900 text-white p-4 shadow-lg sticky top-0 z-20">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-sky-800 rounded-lg"><Navigation className="text-sky-200" size={24} /></div>
            <div><h1 className="font-bold text-lg leading-tight">Navegando en la Salud</h1><p className="text-xs text-sky-300 font-mono flex items-center gap-2">{navigatorName} {myStreak > 0 && <span className="bg-orange-500 text-white px-1.5 rounded-sm flex items-center text-[10px]"><Flame size={10} className="mr-0.5" /> {myStreak} días</span>}</p></div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setShowShareModal(true)} className="bg-white/10 hover:bg-white/20 text-sky-100 hover:text-white p-2 rounded-full transition-colors flex items-center justify-center"><Share2 size={20} /></button>
            <div className="w-px h-6 bg-sky-700/50 mx-1"></div>
            <button onClick={() => setShowLeaveModal(true)} className="text-sky-300 hover:text-red-300 p-2 rounded-full"><UserMinus size={20} /></button>
            <button onClick={handleLogout} className="text-sky-300 hover:text-white p-2 rounded-full"><LogOut size={20} /></button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 md:p-6">
        <div className="flex bg-white rounded-xl shadow-sm p-1 mb-6 border border-slate-200 max-w-xl mx-auto overflow-x-auto">
          {['log','rubric','stats','leaderboard'].map(t => <TabButton key={t} id={t} icon={t==='log'?<ClipboardList size={16}/>:t==='rubric'?<Map size={16}/>:t==='stats'?<TrendingUp size={16}/>:<Trophy size={16}/>} label={t==='log'?'Bitácora':t==='rubric'?'Carta Nav.':t==='stats'?'Estadísticas':'Ranking'} active={activeTab} set={setActiveTab} />)}
        </div>

        {activeTab === 'log' && (
          <div className="space-y-6 animate-fadeIn max-w-lg mx-auto">
            <div className={`bg-white p-6 rounded-2xl shadow-sm border transition-colors ${editingId ? 'border-amber-400 ring-2 ring-amber-100' : 'border-slate-200'}`}>
              <div className="flex justify-between items-center mb-6"><h2 className="text-xl font-bold text-slate-800 flex items-center gap-2"><span className={`p-2 rounded-lg ${editingId ? 'bg-amber-100 text-amber-600' : 'bg-sky-100 text-sky-600'}`}>{editingId ? <Pencil size={20} /> : <Anchor size={20} />}</span>{editingId ? 'Editando' : 'Registrar Día'}</h2>{editingId && <button onClick={()=>{setEditingId(null);setInputs({nutrition:5,rest:5,disconnection:5,exercise:5})}} className="text-sm text-slate-500 hover:text-red-500 flex items-center gap-1 bg-slate-100 px-3 py-1 rounded-full"><X size={14} /> Cancelar</button>}</div>
              <div className="mb-4"><h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1"><Ghost size={14}/> Entrenamiento Invisible</h3><div className="space-y-4 pl-2 border-l-2 border-slate-100"><RangeInput label="Alimentación" value={inputs.nutrition} onChange={(v:number)=>setInputs({...inputs,nutrition:v})} icon={<Utensils size={18}/>} color="text-green-600" /><RangeInput label="Descanso" value={inputs.rest} onChange={(v:number)=>setInputs({...inputs,rest:v})} icon={<Moon size={18}/>} color="text-indigo-600" /><RangeInput label="Desconexión" value={inputs.disconnection} onChange={(v:number)=>setInputs({...inputs,disconnection:v})} icon={<WifiOff size={18}/>} color="text-purple-600" /></div></div>
              <div className="mb-6"><h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1"><Activity size={14}/> Entrenamiento Real</h3><div className="space-y-4 pl-2 border-l-2 border-slate-100"><RangeInput label="Ejercicio" value={inputs.exercise} onChange={(v:number)=>setInputs({...inputs,exercise:v})} icon={<Dumbbell size={18}/>} color="text-orange-600" /></div></div>
              <div className="mt-8 pt-6 border-t border-slate-100">
                 <div className="flex justify-between items-center mb-6 bg-slate-50 p-4 rounded-lg"><span className="text-slate-600 font-medium">Media del día:</span><span className={`text-3xl font-bold ${((inputs.nutrition+inputs.rest+inputs.disconnection+inputs.exercise)/4)>=7?'text-green-600':'text-orange-600'}`}>{((inputs.nutrition+inputs.rest+inputs.disconnection+inputs.exercise)/4).toFixed(1)}</span></div>
                <button onClick={handleSubmitLog} className={`w-full text-white font-bold py-4 rounded-xl shadow-lg transition-all active:scale-[0.98] flex items-center justify-center gap-2 ${editingId?'bg-amber-500 hover:bg-amber-600':'bg-sky-600 hover:bg-sky-700'}`}>{editingId?<><Pencil size={20}/> Actualizar</>:<><Save size={20}/> Guardar</>}</button>
              </div>
            </div>
            <div className="text-center text-xs text-slate-400">Consulta la "Carta Nav." para ver la rúbrica de puntuación.</div>
          </div>
        )}

        {activeTab === 'rubric' && (
          <div className="space-y-8 animate-fadeIn max-w-2xl mx-auto">
             {myAverages && <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 shadow-sm"><h3 className="text-lg font-bold text-amber-800 flex items-center gap-2 mb-4"><Lightbulb size={20} className="text-amber-600"/> Consejos del Capitán</h3><div className="grid gap-3 md:grid-cols-2">{Object.entries(myAverages).map(([k,v]:any)=><div key={k} className="bg-white p-3 rounded-lg border border-amber-100 text-sm shadow-sm"><div className="font-bold text-slate-700 flex justify-between">{k} <span className={`${v>=7?'text-green-600':'text-orange-600'}`}>{v.toFixed(1)}</span></div><p className="text-slate-500 mt-1 italic leading-tight">{v<5?ADVICE_DATABASE[k].low:v>=8?ADVICE_DATABASE[k].high:ADVICE_DATABASE[k].mid}</p></div>)}</div></div>}
             <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden"><div className="p-6 border-b border-slate-100 bg-slate-50"><h3 className="font-bold text-slate-800 text-lg flex items-center gap-2"><Map className="text-sky-600" size={24}/> Carta de Navegación (Rúbrica)</h3><p className="text-sm text-slate-500 mt-1">Guía oficial para puntuar tu día de 0 a 10.</p></div><div className="divide-y divide-slate-100"><div className="bg-sky-50/50 px-6 py-2 text-xs font-bold text-sky-700 uppercase tracking-widest flex items-center gap-2"><Ghost size={12}/> Entrenamiento Invisible</div>{RUBRIC_DATA.filter(r=>r.type==='invisible').map(i=><RubricItem key={i.category} item={i}/>)}<div className="bg-orange-50/50 px-6 py-2 text-xs font-bold text-orange-700 uppercase tracking-widest flex items-center gap-2"><Activity size={12}/> Entrenamiento Real</div>{RUBRIC_DATA.filter(r=>r.type==='real').map(i=><RubricItem key={i.category} item={i}/>)}</div></div>
          </div>
        )}

        {activeTab === 'stats' && (
           <div className="space-y-6 animate-fadeIn max-w-lg mx-auto">
             <div className="bg-gradient-to-r from-orange-500 to-red-500 text-white p-6 rounded-2xl shadow-lg flex justify-between items-center"><div><div className="text-orange-100 text-sm font-medium mb-1 uppercase tracking-wider flex items-center gap-1"><Flame size={14} /> Racha Actual</div><div className="text-4xl font-black">{myStreak} <span className="text-xl font-normal opacity-80">días</span></div><p className="text-xs text-orange-100 mt-2 opacity-80">La constancia es la clave.</p></div><div className="bg-white/20 p-4 rounded-full backdrop-blur-sm"><Trophy size={32} className="text-white"/></div></div>
             <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200"><div className="flex justify-between items-end mb-4"><h3 className="font-bold text-slate-800 text-lg flex items-center gap-2"><TrendingUp className="text-sky-600" size={20}/> Evolución</h3><span className="text-xs text-slate-400">Últimos 10 días</span></div><div className="h-48 w-full bg-slate-50 rounded-lg relative flex items-end px-2 pb-2 overflow-hidden">{myLogs.length>1?<SimpleLineChart data={myLogs.slice(0,10).reverse()}/>:<div className="w-full h-full flex items-center justify-center text-slate-400 text-sm">Necesitas más datos</div>}</div></div>
             <button onClick={downloadCSV} className="w-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold py-3 rounded-xl transition-colors flex items-center justify-center gap-2 border border-slate-300"><Download size={18}/> Descargar Historial</button>
             <div className="space-y-3 pt-4"><h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider px-2">Historial Reciente</h3>{myLogs.slice(0,5).map(l=><div key={l.id} className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex justify-between items-center"><div><div className="flex items-center gap-2 text-sm text-slate-500 mb-1"><Calendar size={14}/> {formatDate(l.timestamp)}</div><div className="flex gap-2 text-xs font-medium text-slate-600"><span className="text-green-600 bg-green-50 px-1 rounded">Ali: {l.nutrition}</span><span className="text-indigo-600 bg-indigo-50 px-1 rounded">Des: {l.rest}</span><span className="text-purple-600 bg-purple-50 px-1 rounded">Dcx: {l.disconnection}</span><span className="text-orange-600 bg-orange-50 px-1 rounded">Eje: {l.exercise}</span></div></div><div className="flex items-center gap-3"><span className={`text-lg font-bold ${l.dailyAverage>=7?'text-green-600':'text-orange-600'}`}>{l.dailyAverage.toFixed(1)}</span><button onClick={()=>handleEditClick(l)} className="p-2 text-slate-400 hover:text-sky-600 bg-slate-50 rounded-full"><Pencil size={16}/></button><button onClick={()=>setLogToDelete(l.id)} className="p-2 text-slate-400 hover:text-red-600 bg-slate-50 rounded-full"><Trash2 size={16}/></button></div></div>)}</div>
           </div>
        )}

        {activeTab === 'leaderboard' && (
          <div className="space-y-6 animate-fadeIn">
            <div className="grid grid-cols-4 gap-2">{[['Alim.',stats.fleetAvg.nutrition,'bg-green-100 text-green-700'],['Desc.',stats.fleetAvg.rest,'bg-indigo-100 text-indigo-700'],['Descx.',stats.fleetAvg.disconnection,'bg-purple-100 text-purple-700'],['Ejer.',stats.fleetAvg.exercise,'bg-orange-100 text-orange-700']].map(([t,v,c]:any)=><MiniStat key={t} title={t} value={v} color={c}/>)}</div>
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
               <div className="p-4 border-b border-slate-100 bg-slate-50"><h3 className="font-bold text-slate-800 flex items-center gap-2"><Ship className="text-sky-600" size={20}/> Ranking de Flota</h3></div>
               {stats.leaderboard.length===0?<div className="p-12 text-center text-slate-400">Sin registros...</div>:<div className="overflow-x-auto"><table className="w-full text-left text-sm border-collapse"><thead className="bg-slate-50 text-slate-500 uppercase text-xs"><tr><th className="p-3 text-center">#</th><th className="p-3 min-w-[140px]">Navegante</th><th className="p-2 text-center text-green-700"><Utensils size={14} className="mx-auto"/></th><th className="p-2 text-center text-indigo-700"><Moon size={14} className="mx-auto"/></th><th className="p-2 text-center text-purple-700"><WifiOff size={14} className="mx-auto"/></th><th className="p-2 text-center text-orange-700"><Dumbbell size={14} className="mx-auto"/></th><th className="p-3 text-center font-bold">Media</th><th className="p-3 text-center">Racha</th><th className="p-3 min-w-[180px]">Valoración</th></tr></thead><tbody className="divide-y divide-slate-100">{stats.leaderboard.map((n,i)=>{const a=getSeaAssessment(n);return(<tr key={n.userName} className={n.userName===navigatorName?'bg-sky-50':'hover:bg-slate-50'}><td className="p-3 text-center font-bold text-slate-400">{i+1}</td><td className="p-3 font-medium text-slate-800">{n.userName}<div className="text-[10px] text-slate-400 font-normal">{n.entriesCount} días</div></td><td className="p-2 text-center text-slate-500 bg-green-50/20">{n.nutritionAvg.toFixed(1)}</td><td className="p-2 text-center text-slate-500 bg-indigo-50/20">{n.restAvg.toFixed(1)}</td><td className="p-2 text-center text-slate-500 bg-purple-50/20">{n.disconnectionAvg.toFixed(1)}</td><td className="p-2 text-center text-slate-500 bg-orange-50/20">{n.exerciseAvg.toFixed(1)}</td><td className="p-3 text-center"><span className={`font-bold px-2 py-1 rounded-lg ${a.isGood?'bg-green-100 text-green-700':'bg-red-100 text-red-700'}`}>{n.average.toFixed(1)}</span></td><td className="p-3 text-center font-bold text-orange-600">{n.currentStreak>0?`🔥 ${n.currentStreak}`:'-'}</td><td className="p-3"><div className="flex items-center gap-2">{a.icon}<div><div className="text-[10px] font-bold uppercase text-slate-500">{a.statusTitle}</div><div className="text-xs text-slate-600 leading-none">{a.message}</div></div></div></td></tr>)})}</tbody></table></div>}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

const TabButton=({id,icon,label,active,set}:any)=>(<button onClick={()=>set(id)} className={`flex-1 flex items-center justify-center gap-2 py-3 px-2 rounded-lg font-medium text-sm transition-all whitespace-nowrap ${active === id ? 'bg-sky-100 text-sky-800 shadow-sm' : 'text-slate-500 hover:bg-slate-50'}`}>{icon} {label}</button>);
const RangeInput=({label,value,onChange,icon,color}:any)=>(<div><div className="flex justify-between items-end mb-2"><label className={`font-bold text-lg flex items-center gap-2 ${color}`}>{icon} {label}</label><span className={`text-2xl font-bold ${value>=7?'text-green-600':value<5?'text-red-500':'text-slate-600'}`}>{value}</span></div><input type="range" min="0" max="10" step="1" value={value} onChange={(e)=>onChange(parseInt(e.target.value))} className="w-full h-4 bg-slate-200 rounded-full appearance-none cursor-pointer accent-sky-600 hover:accent-sky-500 transition-all"/></div>);
const RubricItem=({item}:any)=>(<div className="p-6"><div className="flex items-center gap-3 mb-4"><div className={`p-2 rounded-lg ${item.bg} ${item.color}`}>{item.icon}</div><h4 className={`text-lg font-bold ${item.color}`}>{item.category}</h4></div><div className="grid grid-cols-2 gap-4"><div className="bg-red-50 p-3 rounded-lg border border-red-100"><div className="text-red-800 font-bold text-2xl mb-1">0</div><p className="text-xs text-red-700 leading-snug">{item.low}</p></div><div className="bg-green-50 p-3 rounded-lg border border-green-100"><div className="text-green-800 font-bold text-2xl mb-1">10</div><p className="text-xs text-green-700 leading-snug">{item.high}</p></div></div></div>);
const MiniStat=({title,value,color}:any)=>(<div className={`p-3 rounded-xl text-center ${color}`}><div className="text-[10px] font-bold uppercase opacity-70">{title}</div><div className="text-xl font-black">{value.toFixed(1)}</div></div>);
const SimpleLineChart=({data}:any)=>(<svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full overflow-visible"><line x1="0" y1="50" x2="100" y2="50" stroke="#e2e8f0" strokeWidth="0.5" strokeDasharray="2"/><polyline fill="none" stroke="#0ea5e9" strokeWidth="2" points={data.map((d:any,i:number)=>`${(i/(data.length-1))*100},${100-(d.dailyAverage/10)*100}`).join(' ')} vectorEffect="non-scaling-stroke"/>{data.map((d:any,i:number)=><circle key={i} cx={(i/(data.length-1))*100} cy={100-(d.dailyAverage/10)*100} r="3" fill={d.dailyAverage>=7?'#16a34a':'#ea580c'} stroke="white" strokeWidth="0.5" vectorEffect="non-scaling-stroke"/>)}</svg>);
