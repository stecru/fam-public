"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase, isSupabaseConfigured } from "../lib/supabase";

/* Fam — public version.
   With NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY set, data
   lives in Supabase (see supabase/schema.sql) so family on any phone share
   one Fam. Without them it runs in local demo mode (this browser only),
   which is how you preview it before creating accounts. */

const LS_KEY = "fam-public-v1";
const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
const makeCode = () =>
  Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("");
const nowIso = () => new Date().toISOString();
function weekKey(d = new Date()) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date - yearStart) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
function lastSeenLabel(iso) {
  if (!iso) return "not seen yet";
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 2) return "on Fam now";
  if (mins < 60) return `last on ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `last on ${hrs}h ago`;
  return `last on ${Math.floor(hrs / 24)}d ago`;
}
const isOnline = (iso) => iso && Date.now() - new Date(iso).getTime() < 120000;
function colourEmoji(c){
  const map={blue:"🔵",red:"🔴",green:"🟢",yellow:"🟡",orange:"🟠",purple:"🟣",pink:"🩷",black:"⚫",white:"⚪",brown:"🟤",grey:"⚪",gray:"⚪",gold:"🟡",silver:"⚪",teal:"🔵",turquoise:"🔵",navy:"🔵",maroon:"🔴",lime:"🟢",violet:"🟣",magenta:"🩷",cyan:"🔵",beige:"🟤",tan:"🟤",cream:"⚪",olive:"🟢",coral:"🟠",salmon:"🩷",lavender:"🟣",indigo:"🟣",aqua:"🔵",mint:"🟢",peach:"🟠",rose:"🩷",burgundy:"🔴",khaki:"🟤",bronze:"🟤",copper:"🟠",charcoal:"⚫",ivory:"⚪"};
  const key=String(c||"").trim().toLowerCase();
  return map[key] || Object.entries(map).find(([k])=>key.includes(k))?.[1] || "🎨";
}
function birthdayLabel(b){ if(!b) return null; return new Date(b+"T12:00:00").toLocaleDateString([], {month:"long", day:"numeric"}); }
function Avatar({member,size=44}){
  if(member?.avatar_url) return <img src={member.avatar_url} alt={member.name} style={{width:size,height:size,borderRadius:"50%",objectFit:"cover",flex:"0 0 auto"}} />;
  return <span style={{width:size,height:size,borderRadius:"50%",background:"#1b5fb8",color:"#fff",display:"inline-flex",alignItems:"center",justifyContent:"center",fontWeight:800,flex:"0 0 auto"}}>{(member?.name||"?").slice(0,1).toUpperCase()}</span>;
}

function FamilyGraphic({ size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-label="Family" role="img">
      <path d="M32 8c-2.5-3.6-8-3.4-9.6.4C21 11.8 23 15 32 21c9-6 11-9.2 9.6-12.6C40 4.6 34.5 4.4 32 8z" fill="#4da3ff" />
      <circle cx="18" cy="28" r="5" fill="#f5f7fa" />
      <path d="M18 34v16M18 40l-6 6M18 40l8 5" stroke="#f5f7fa" strokeWidth="4" strokeLinecap="round" fill="none" />
      <circle cx="46" cy="28" r="5" fill="#f5f7fa" />
      <path d="M46 34v16M46 40l6 6M46 40l-8 5" stroke="#f5f7fa" strokeWidth="4" strokeLinecap="round" fill="none" />
      <circle cx="32" cy="38" r="4" fill="#4da3ff" />
      <path d="M32 43v10M26 45l6 2 6-2" stroke="#4da3ff" strokeWidth="4" strokeLinecap="round" fill="none" />
    </svg>
  );
}


function TabIcon({id}) {
  const paths = {
    home: <path d="M4 11l8-7 8 7v9h-6v-6H10v6H4z" />,
    chat: <path d="M4 5h16v11H9l-5 4z" />,
    photos: <><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M3 17l5-4 4 3 3-2 6 4"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></>,
    profile: <><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></>,
    checkin: <><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></>,
  };
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[id]}</svg>;
}

const emptyData = (fam) => ({
  fam, members: [], messages: [], reads: [], photos: [], photoViews: [],
  events: [], rsvps: [], checkins: [], albums: [],
});

export default function Page() {
  const [data, setData] = useState(null); // assembled Fam data
  const [meId, setMeId] = useState(null);
  const [tab, setTab] = useState("home");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [viewedPhoto, setViewedPhoto] = useState(null);
  const [albumFilter, setAlbumFilter] = useState("all");
  const [avatarEdit, setAvatarEdit] = useState(null); // {src, scale, x, y}
  const dragRef = useRef(null);
  const localRef = useRef({ fams: {}, session: null });

  const saveLocal = () => localStorage.setItem(LS_KEY, JSON.stringify(localRef.current));
  const me = data?.members.find((m) => m.id === meId) || null;
  const memberName = useCallback(
    (id) => data?.members.find((m) => m.id === id)?.name || "Someone",
    [data]
  );

  /* ---------- loading ---------- */
  const loadSupabaseFam = useCallback(async (famId) => {
    const [fam, members, messages, reads, photos, photoViews, events, rsvps, checkins, albums] =
      await Promise.all([
        supabase.from("fams").select("*").eq("id", famId).single(),
        supabase.from("members").select("*").eq("fam_id", famId).order("created_at"),
        supabase.from("messages").select("*").eq("fam_id", famId).order("created_at"),
        supabase.from("message_reads").select("*").eq("fam_id", famId),
        supabase.from("photos").select("*").eq("fam_id", famId).order("created_at", { ascending: false }),
        supabase.from("photo_views").select("*").eq("fam_id", famId),
        supabase.from("events").select("*").eq("fam_id", famId).order("starts_at"),
        supabase.from("rsvps").select("*").eq("fam_id", famId),
        supabase.from("checkins").select("*").eq("fam_id", famId).order("created_at", { ascending: false }),
        supabase.from("albums").select("*").eq("fam_id", famId).order("created_at"),
      ]);
    if (fam.error) throw fam.error;
    setData({
      fam: fam.data, members: members.data || [], messages: messages.data || [],
      reads: reads.data || [], photos: photos.data || [], photoViews: photoViews.data || [],
      events: events.data || [], rsvps: rsvps.data || [], checkins: checkins.data || [], albums: albums.data || [],
    });
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const raw = localStorage.getItem(LS_KEY);
        if (raw) localRef.current = JSON.parse(raw);
        const session = localRef.current.session;
        if (!session) return;
        setMeId(session.memberId);
        if (isSupabaseConfigured) await loadSupabaseFam(session.famId);
        else if (localRef.current.fams[session.famId]) setData(localRef.current.fams[session.famId]);
      } catch (e) { setError(e.message || "Could not load your Fam."); }
    })();
  }, [loadSupabaseFam]);

  // Presence heartbeat + light polling so other phones' activity shows up.
  useEffect(() => {
    if (!data || !meId) return;
    const beat = async () => {
      if (isSupabaseConfigured) {
        await supabase.from("members").update({ last_seen_at: nowIso() }).eq("id", meId);
        loadSupabaseFam(data.fam.id).catch(() => {});
      } else {
        mutateLocal((d) => {
          const m = d.members.find((x) => x.id === meId);
          if (m) m.last_seen_at = nowIso();
        }, false);
      }
    };
    beat();
    const t = setInterval(beat, 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.fam?.id, meId]);

  function mutateLocal(fn, rerender = true) {
    const famId = localRef.current.session?.famId;
    if (!famId) return;
    const d = localRef.current.fams[famId];
    fn(d);
    saveLocal();
    if (rerender) setData({ ...d });
  }

  /* ---------- create / join ---------- */
  async function createFam(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const famName = String(fd.get("famName") || "").trim();
    const yourName = String(fd.get("yourName") || "").trim();
    if (!famName || !yourName) return;
    setBusy(true); setError("");
    try {
      const fam = { id: uid(), name: famName, invite_code: makeCode(), created_at: nowIso() };
      const member = { id: uid(), fam_id: fam.id, name: yourName, last_seen_at: nowIso(), created_at: nowIso() };
      if (isSupabaseConfigured) {
        const { error: e1 } = await supabase.from("fams").insert({ id: fam.id, name: fam.name, invite_code: fam.invite_code });
        if (e1) throw e1;
        const { error: e2 } = await supabase.from("members").insert(member);
        if (e2) throw e2;
      } else {
        const d = emptyData(fam); d.members.push(member);
        localRef.current.fams[fam.id] = d;
      }
      localRef.current.session = { famId: fam.id, memberId: member.id };
      saveLocal(); setMeId(member.id);
      if (isSupabaseConfigured) await loadSupabaseFam(fam.id);
      else setData(localRef.current.fams[fam.id]);
      setTab("home");
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function joinFam(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const code = String(fd.get("code") || "").trim().toUpperCase();
    const yourName = String(fd.get("yourName") || "").trim();
    if (!code || !yourName) return;
    setBusy(true); setError("");
    try {
      let fam;
      if (isSupabaseConfigured) {
        const { data: rows, error: err } = await supabase.from("fams").select("*").eq("invite_code", code);
        if (err) throw err;
        fam = rows?.[0];
      } else {
        fam = Object.values(localRef.current.fams).find((d) => d.fam.invite_code === code)?.fam;
      }
      if (!fam) throw new Error("No Fam found with that code. Check it and try again.");
      const member = { id: uid(), fam_id: fam.id, name: yourName, last_seen_at: nowIso(), created_at: nowIso() };
      if (isSupabaseConfigured) {
        const { error: err } = await supabase.from("members").insert(member);
        if (err) throw err;
      } else {
        localRef.current.fams[fam.id].members.push(member);
      }
      localRef.current.session = { famId: fam.id, memberId: member.id };
      saveLocal(); setMeId(member.id);
      if (isSupabaseConfigured) await loadSupabaseFam(fam.id);
      else setData({ ...localRef.current.fams[fam.id] });
      setTab("home");
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  function leave() {
    localRef.current.session = null; saveLocal();
    setData(null); setMeId(null); setTab("home");
  }

  /* ---------- actions ---------- */
  async function refresh() {
    if (isSupabaseConfigured && data) await loadSupabaseFam(data.fam.id);
  }

  async function sendMessage(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = String(fd.get("body") || "").trim();
    if (!body) return;
    e.target.reset();
    const msg = { id: uid(), fam_id: data.fam.id, member_id: meId, body, created_at: nowIso() };
    if (isSupabaseConfigured) { await supabase.from("messages").insert(msg); await refresh(); }
    else mutateLocal((d) => d.messages.push(msg));
  }

  // Mark everything read when the chat tab is open -> seen-by receipts.
  useEffect(() => {
    if (tab !== "chat" || !data || !meId) return;
    const unread = data.messages.filter(
      (m) => m.member_id !== meId && !data.reads.some((r) => r.message_id === m.id && r.member_id === meId)
    );
    if (!unread.length) return;
    const rows = unread.map((m) => ({ id: uid(), fam_id: data.fam.id, message_id: m.id, member_id: meId, read_at: nowIso() }));
    if (isSupabaseConfigured) {
      supabase.from("message_reads").insert(rows).then(() => refresh());
    } else mutateLocal((d) => d.reads.push(...rows));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, data?.messages?.length, meId]);

  async function addPhoto(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const file = fd.get("photo");
    const oneTime = fd.get("oneTime") === "on";
    if (!file || !file.size) return;
    const url = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
    const photo = { id: uid(), fam_id: data.fam.id, member_id: meId, url, one_time: oneTime, album_id: String(fd.get("albumId") || "") || null, created_at: nowIso() };
    e.target.reset();
    if (isSupabaseConfigured) { await supabase.from("photos").insert(photo); await refresh(); }
    else mutateLocal((d) => d.photos.unshift(photo));
  }

  async function createAlbum(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get("albumName") || "").trim();
    if (!name) return;
    const album = { id: uid(), fam_id: data.fam.id, member_id: meId, name, created_at: nowIso() };
    e.target.reset();
    if (isSupabaseConfigured) {
      const { error: err } = await supabase.from("albums").insert(album);
      if (err) { setError(err.message); return; }
      await refresh();
    } else mutateLocal((d) => { d.albums = d.albums || []; d.albums.push(album); });
    setAlbumFilter(album.id);
  }

  async function viewOneTime(photo) {
    setViewedPhoto(photo);
    const view = { id: uid(), fam_id: data.fam.id, photo_id: photo.id, member_id: meId, viewed_at: nowIso() };
    if (isSupabaseConfigured) { await supabase.from("photo_views").insert(view); }
    else mutateLocal((d) => d.photoViews.push(view));
  }

  async function addEvent(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const ev = {
      id: uid(), fam_id: data.fam.id, member_id: meId,
      title: String(fd.get("title") || "").trim(),
      starts_at: new Date(String(fd.get("startsAt"))).toISOString(),
      location: String(fd.get("location") || "").trim(), created_at: nowIso(),
    };
    if (!ev.title || isNaN(new Date(ev.starts_at))) return;
    e.target.reset();
    if (isSupabaseConfigured) { await supabase.from("events").insert(ev); await refresh(); }
    else mutateLocal((d) => { d.events.push(ev); d.events.sort((a, b) => a.starts_at.localeCompare(b.starts_at)); });
  }

  async function rsvp(eventId, status) {
    const row = { id: uid(), fam_id: data.fam.id, event_id: eventId, member_id: meId, status };
    if (isSupabaseConfigured) {
      await supabase.from("rsvps").upsert(row, { onConflict: "event_id,member_id" });
      await refresh();
    } else mutateLocal((d) => {
      d.rsvps = d.rsvps.filter((r) => !(r.event_id === eventId && r.member_id === meId));
      d.rsvps.push(row);
    });
  }

  async function submitCheckin(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const row = {
      id: uid(), fam_id: data.fam.id, member_id: meId, week: weekKey(),
      rating: Number(fd.get("rating")), struggle: String(fd.get("struggle") || "").trim(),
      win: String(fd.get("win") || "").trim(), created_at: nowIso(),
    };
    if (isSupabaseConfigured) {
      await supabase.from("checkins").upsert(row, { onConflict: "fam_id,member_id,week" });
      await refresh();
    } else mutateLocal((d) => {
      d.checkins = d.checkins.filter((c) => !(c.member_id === meId && c.week === row.week));
      d.checkins.unshift(row);
    });
    setTab("checkin");
  }

  async function saveProfile(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const file = fd.get("avatar");
    let avatar_url = me.avatar_url || null;
    if (avatarEdit) {
      avatar_url = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = 400; canvas.height = 400;
          const ctx = canvas.getContext("2d");
          const base = Math.max(400 / img.width, 400 / img.height) * avatarEdit.scale;
          const w = img.width * base, h = img.height * base;
          ctx.drawImage(img, (400 - w) / 2 + avatarEdit.x * 2, (400 - h) / 2 + avatarEdit.y * 2, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.onerror = reject; img.src = avatarEdit.src;
      });
    } else if (file && file.size) {
      avatar_url = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const size = Math.min(img.width, img.height);
          const canvas = document.createElement("canvas");
          canvas.width = 400; canvas.height = 400;
          canvas.getContext("2d").drawImage(img, (img.width-size)/2, (img.height-size)/2, size, size, 0, 0, 400, 400);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.onerror = reject; img.src = URL.createObjectURL(file);
      });
    }
    const updates = {
      name: String(fd.get("name") || me.name).trim() || me.name,
      avatar_url,
      birthday: String(fd.get("birthday") || "") || null,
      fav_colour: String(fd.get("favColour") || "").trim() || null,
    };
    setBusy(true); setError("");
    try {
      if (isSupabaseConfigured) {
        const { error: err } = await supabase.from("members").update(updates).eq("id", meId);
        if (err) throw err;
        await refresh();
      } else mutateLocal((d) => Object.assign(d.members.find((m) => m.id === meId), updates));
      setAvatarEdit(null);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const isHost = data?.members?.[0]?.id === meId;
  async function renameFam(e) {
    e.preventDefault();
    const name = String(new FormData(e.target).get("famName") || "").trim();
    if (!name || !isHost) return;
    setBusy(true); setError("");
    try {
      if (isSupabaseConfigured) {
        const { error: err } = await supabase.from("fams").update({ name }).eq("id", data.fam.id);
        if (err) throw err;
        await refresh();
      } else mutateLocal((d) => { d.fam.name = name; });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const thisWeek = useMemo(
    () => (data ? data.checkins.filter((c) => c.week === weekKey()) : []),
    [data]
  );
  const avg = thisWeek.length
    ? (thisWeek.reduce((s, c) => s + c.rating, 0) / thisWeek.length).toFixed(1)
    : null;
  const myCheckin = thisWeek.find((c) => c.member_id === meId);

  /* ---------- onboarding ---------- */
  if (!data || !me) {
    return (
      <main className="wrap">
        <div className="hero">
          <div className="logo">Fam<span className="dot">.</span><FamilyGraphic size={52} /></div>
          <p className="tag">Your people, in one place.</p>
          <p className="sub">Messages, photos, a shared calendar, and a weekly check-in — no matter what phone anyone has.</p>
        </div>
        {error && <div className="error">{error}</div>}
        {!isSupabaseConfigured && (
          <div className="notice">Preview mode: data stays in this browser. Add your free Supabase keys (see README) and redeploy so family on any phone can join for real.</div>
        )}
        <form className="card" onSubmit={createFam}>
          <h2>Start a Fam</h2>
          <label>Fam name</label>
          <input name="famName" placeholder="e.g. The Crump Family" required />
          <label>Your name</label>
          <input name="yourName" placeholder="Your name" required />
          <button className="btn" disabled={busy}>{busy ? "Creating…" : "Create Fam"}</button>
        </form>
        <form className="card" onSubmit={joinFam}>
          <h2>Join a Fam</h2>
          <label>Invite code</label>
          <input name="code" placeholder="ABC123" required style={{ textTransform: "uppercase" }} />
          <label>Your name</label>
          <input name="yourName" placeholder="Your name" required />
          <button className="btn secondary" disabled={busy}>{busy ? "Joining…" : "Join Fam"}</button>
        </form>
      </main>
    );
  }

  const inviteText = `Join our Fam "${data.fam.name}" — your people, in one place. Open ${typeof window !== "undefined" ? window.location.origin : ""} and enter code ${data.fam.invite_code}`;
  const seenBy = (msgId) =>
    data.reads.filter((r) => r.message_id === msgId && r.member_id !== meId).map((r) => memberName(r.member_id));
  const visiblePhotos = data.photos.filter((p) => albumFilter === "all" || (albumFilter === "none" ? !p.album_id : p.album_id === albumFilter)).filter(
    (p) => !p.one_time || p.member_id === meId ||
      !data.photoViews.some((v) => v.photo_id === p.id && v.member_id === meId)
  );

  return (
    <main className="wrap">
      <header className="header">
        <div className="name">{data.fam.name} <FamilyGraphic size={30} /></div>
        <button className="btn small secondary" onClick={leave}>Leave</button>
      </header>
      {error && <div className="error">{error}</div>}

      {(tab === "home" || tab === "chat") && (
        <>
          <div className="card">
            <h3>Chat</h3>
            {data.messages.length === 0 && <p className="muted">No messages yet. Say hello to your Fam.</p>}
            {data.messages.map((m) => (
              <div key={m.id}>
                <div className={`msg ${m.member_id === meId ? "mine" : ""}`}>
                  <div className="who">{memberName(m.member_id)} · {new Date(m.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</div>
                  {m.body}
                </div>
                {m.member_id === meId && seenBy(m.id).length > 0 && (
                  <div className="seen">Seen by {seenBy(m.id).join(", ")}</div>
                )}
              </div>
            ))}
          </div>
          <form className="card row" onSubmit={sendMessage}>
            <input name="body" placeholder="Message your Fam…" autoComplete="off" />
            <button className="btn small" style={{ flex: "0 0 auto" }}>Send</button>
          </form>
        </>
      )}

      {(tab === "home" || tab === "photos") && (
        <>
          <div className={tab === "home" ? "card" : ""}>{tab === "home" && <h3>Photos</h3>}
          {tab === "photos" && <form className="card" onSubmit={createAlbum}>
            <h3>Shared Fam albums</h3>
            <div className="row">
              <input name="albumName" placeholder="e.g. Christmas 2026" required />
              <button className="btn small" style={{ flex: "0 0 auto" }}>Create album</button>
            </div>
            <label>Viewing</label>
            <select value={albumFilter} onChange={(e) => setAlbumFilter(e.target.value)}>
              <option value="all">All photos</option>
              <option value="none">No album</option>
              {(data.albums || []).map((a) => <option key={a.id} value={a.id}>{a.name} ({data.photos.filter((x) => x.album_id === a.id).length})</option>)}
            </select>
          </form>}
          {tab === "photos" && <form className="card" onSubmit={addPhoto}>
            <h3>Photos</h3>
            <label>Album</label>
            <select name="albumId" defaultValue={albumFilter !== "all" && albumFilter !== "none" ? albumFilter : ""} key={albumFilter}>
              <option value="">No album</option>
              {(data.albums || []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <input type="file" name="photo" accept="image/*" required />
            <label className="row" style={{ justifyContent: "flex-start" }}>
              <input type="checkbox" name="oneTime" style={{ width: "auto", flex: "0 0 auto" }} />
              <span>One-time photo — vanishes after each person views it</span>
            </label>
            <button className="btn">Share photo</button>
          </form>}
          {viewedPhoto && (
            <div className="card">
              <img src={viewedPhoto.url} alt="One-time photo" style={{ width: "100%", borderRadius: 14 }} />
              <p className="muted">One-time photo from {memberName(viewedPhoto.member_id)}. It disappears when you leave this screen.</p>
              <button className="btn secondary" onClick={() => { setViewedPhoto(null); refresh(); }}>Done</button>
            </div>
          )}
          <div className="grid">
            {visiblePhotos.map((p) =>
              p.one_time && p.member_id === meId ? (
                <div key={p.id} className="onetime" style={{position:"relative",overflow:"hidden",padding:0}}>
                  <img src={p.url} alt="" style={{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"cover",filter:"blur(24px) brightness(0.7)",transform:"scale(1.2)"}} />
                  <span style={{position:"relative",display:"flex",flexDirection:"column",gap:6,alignItems:"center",textAlign:"center",padding:12}}>
                    <strong>One-time photo sent</strong>
                    <span className="small">Opened by {data.photoViews.filter((v) => v.photo_id === p.id).map((v) => memberName(v.member_id)).join(", ") || "no one yet"}</span>
                  </span>
                </div>
              ) : p.one_time && p.member_id !== meId ? (
                <button key={p.id} className="onetime" onClick={() => viewOneTime(p)} style={{position:"relative",overflow:"hidden",padding:0}}>
                  <img src={p.url} alt="" style={{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"cover",filter:"blur(24px) brightness(0.7)",transform:"scale(1.2)"}} />
                  <span style={{position:"relative",display:"flex",flexDirection:"column",gap:6,alignItems:"center"}}>
                    <strong>One-time photo</strong><span className="small">from {memberName(p.member_id)} · tap to view once</span>
                  </span>
                </button>
              ) : (
                <div key={p.id}>
                  <img src={p.url} alt={`Photo from ${memberName(p.member_id)}`} />
                  <div className="muted small" style={{ marginTop: 4 }}>
                    {memberName(p.member_id)}{p.album_id ? ` · ${(data.albums || []).find((a) => a.id === p.album_id)?.name || "Album"}` : ""}{p.one_time ? ` · one-time · viewed by ${data.photoViews.filter((v) => v.photo_id === p.id).map((v) => memberName(v.member_id)).join(", ") || "no one yet"}` : ""}
                  </div>
                </div>
              )
            )}
          </div>
          {visiblePhotos.length === 0 && <p className="muted">No photos yet.</p>}
          </div>
        </>
      )}

      {(tab === "home" || tab === "calendar") && (
        <>
          <div className={tab === "home" ? "card" : ""}>{tab === "home" && <h3 style={{marginBottom:0}}>Calendar</h3>}
          {tab === "calendar" && <form className="card" onSubmit={addEvent}>
            <h3>Calendar</h3>
            <label>What</label><input name="title" placeholder="e.g. Sunday dinner" required />
            <label>When</label><input type="datetime-local" name="startsAt" required />
            <label>Where (optional)</label><input name="location" placeholder="Location" />
            <button className="btn">Add event</button>
          </form>}
          {(tab === "home" ? data.events.filter((ev) => new Date(ev.starts_at) >= new Date(new Date().setHours(0,0,0,0))) : data.events).map((ev) => {
            const mine = data.rsvps.find((r) => r.event_id === ev.id && r.member_id === meId)?.status;
            const going = data.rsvps.filter((r) => r.event_id === ev.id && r.status === "going").map((r) => memberName(r.member_id));
            return (
              <div className={tab === "home" ? "" : "card"} key={ev.id} style={tab === "home" ? {paddingTop:14,marginTop:14,borderTop:"1px solid var(--border)"} : undefined}>
                <h3 style={{marginBottom:4}}>{ev.title}</h3>
                <p className="muted">{new Date(ev.starts_at).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{ev.location ? ` · ${ev.location}` : ""}</p>
                <p className="muted small">Going: {going.join(", ") || "no one yet"}</p>
                <div className="row">
                  {["going", "maybe", "cant"].map((s) => (
                    <button key={s} className={`btn small ${mine === s ? "" : "secondary"}`} onClick={() => rsvp(ev.id, s)}>
                      {s === "going" ? "Going" : s === "maybe" ? "Maybe" : "Can't"}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {(tab === "home" ? data.events.filter((ev) => new Date(ev.starts_at) >= new Date(new Date().setHours(0,0,0,0))) : data.events).length === 0 && <p className="muted">{tab === "home" ? "No upcoming events." : "No events yet."}</p>}
          </div>
        </>
      )}

      {(tab === "home" || tab === "checkin") && (
        <>
          {(tab === "checkin" || !myCheckin) && <form className="card" onSubmit={submitCheckin} key={myCheckin?.id || "new"}>
            <h3>Weekly check-in</h3>
            <label>On a scale of 1–10, how was your week?</label>
            <input type="range" name="rating" min="1" max="10" defaultValue={myCheckin?.rating || 7}
              onInput={(e) => { e.target.nextSibling.textContent = `${e.target.value}/10`; }} />
            <div className="score">{myCheckin?.rating || 7}/10</div>
            <label>What is one thing you struggled with?</label>
            <textarea name="struggle" defaultValue={myCheckin?.struggle || ""} placeholder="Be real — this is your Fam." />
            <label>What was your win of the week?</label>
            <textarea name="win" defaultValue={myCheckin?.win || ""} placeholder="Big or small, it counts." />
            <button className="btn">{myCheckin ? "Update check-in" : "Add your weekly check-in"}</button>
          </form>}
          <div className="card">
            <h3>How everyone is doing {avg ? `· Fam average ${avg}/10` : ""}</h3>
            {thisWeek.map((c) => (
              <div className="member" key={c.id} style={{ alignItems: "flex-start" }}>
                <div>
                  <strong>{memberName(c.member_id)}</strong> <span className="badge">{c.rating}/10</span>
                  {c.struggle && <div className="muted small">Struggled: {c.struggle}</div>}
                  {c.win && <div className="muted small">Win: {c.win}</div>}
                </div>
              </div>
            ))}
            {thisWeek.length === 0 && <p className="muted">No check-ins yet this week.</p>}
            <p className="muted small">Not checked in: {data.members.filter((m) => !thisWeek.some((c) => c.member_id === m.id)).map((m) => m.name).join(", ") || "everyone's in"}</p>
          </div>
        </>
      )}

      {tab === "home" && (
        <>
<div className="card">
            <h3>The Fam</h3>
            {data.members.map((m) => (
              <div className="member" key={m.id}>
                <span style={{display:"flex",alignItems:"center",gap:10}}><Avatar member={m} size={40} /><span><span className={`presence ${isOnline(m.last_seen_at) ? "on" : ""}`} />{m.name}{m.id === meId ? " (you)" : ""}
                {(m.birthday || m.fav_colour) && <div className="muted small">{[m.birthday ? `🎂 ${birthdayLabel(m.birthday)}` : null, m.fav_colour ? `${colourEmoji(m.fav_colour)} ${m.fav_colour}` : null].filter(Boolean).join(" · ")}</div>}
                </span></span>
                <span className="muted small">{lastSeenLabel(m.last_seen_at)}</span>
              </div>
            ))}
          </div>
                  </>
      )}

      {tab === "profile" && (
        <>
          {isHost && (
            <form className="card" onSubmit={renameFam} key={data.fam.name}>
              <h3>Fam name</h3>
              <p className="muted small">You started this Fam, so you can rename it.</p>
              <input name="famName" defaultValue={data.fam.name} required />
              <button className="btn" disabled={busy}>{busy ? "Saving…" : "Change Fam name"}</button>
            </form>
          )}
        <div className="card">
            <h3>Expand the Fam</h3>
            <div className="code">{data.fam.invite_code}</div>
            <p className="muted">Anyone with this code can join — iPhone or Android, no other app needed.</p>
            <div className="row">
              <a className="btn small" style={{ textAlign: "center", textDecoration: "none" }} href={`sms:?&body=${encodeURIComponent(inviteText)}`}>Text invite</a>
              <button className="btn small secondary" onClick={() => navigator.clipboard?.writeText(inviteText)}>Copy invite</button>
            </div>
          </div>
          <form className="card" onSubmit={saveProfile} key={me.id + (me.avatar_url ? "1" : "0")}>
            <h3>My profile</h3>
            <div style={{display:"flex",alignItems:"center",gap:14}}><Avatar member={me} size={72} /><div><strong>{me.name}</strong><div className="muted small">Your Fam sees this</div></div></div>
            <label>Profile pic</label>
            <input type="file" name="avatar" accept="image/*" onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setAvatarEdit({ src: URL.createObjectURL(f), scale: 1, x: 0, y: 0 });
            }} />
            {avatarEdit && (
              <div style={{marginTop:14,textAlign:"center"}}>
                <div
                  style={{width:200,height:200,borderRadius:"50%",overflow:"hidden",margin:"0 auto",touchAction:"none",cursor:"grab",border:"2px solid var(--blue)",position:"relative",background:"#000"}}
                  onPointerDown={(e) => { dragRef.current = { px: e.clientX, py: e.clientY, x: avatarEdit.x, y: avatarEdit.y }; e.target.setPointerCapture?.(e.pointerId); }}
                  onPointerMove={(e) => { if (!dragRef.current) return; setAvatarEdit((a) => ({ ...a, x: dragRef.current.x + (e.clientX - dragRef.current.px), y: dragRef.current.y + (e.clientY - dragRef.current.py) })); }}
                  onPointerUp={() => { dragRef.current = null; }}
                >
                  <img src={avatarEdit.src} alt="Crop preview" draggable={false}
                    style={{position:"absolute",left:"50%",top:"50%",width:"100%",height:"100%",objectFit:"cover",transform:`translate(calc(-50% + ${avatarEdit.x}px), calc(-50% + ${avatarEdit.y}px)) scale(${avatarEdit.scale})`,pointerEvents:"none"}} />
                </div>
                <p className="muted small">Drag to align in the circle</p>
                <label>Zoom</label>
                <input type="range" min="1" max="3" step="0.01" value={avatarEdit.scale}
                  onChange={(e) => setAvatarEdit((a) => ({ ...a, scale: Number(e.target.value) }))} />
              </div>
            )}
            <label>Name</label>
            <input name="name" defaultValue={me.name} required />
            <label>Birthday</label>
            <input type="date" name="birthday" defaultValue={me.birthday || ""} />
            <label>Favourite colour</label>
            <input name="favColour" defaultValue={me.fav_colour || ""} placeholder="e.g. Blue" />
            <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
          </form>
          <div className="card">
            <h3>Fam profiles</h3>
            {data.members.map((m) => (
              <div className="member" key={m.id}>
                <span style={{display:"flex",alignItems:"center",gap:12}}><Avatar member={m} size={52} /><span><strong>{m.name}{m.id === meId ? " (you)" : ""}</strong>
                <div className="muted small">{[m.birthday ? `🎂 ${birthdayLabel(m.birthday)}` : null, m.fav_colour ? `${colourEmoji(m.fav_colour)} ${m.fav_colour}` : null].filter(Boolean).join(" · ") || "No details yet"}</div>
                </span></span>
              </div>
            ))}
          </div>
        </>
      )}

      <nav className="tabs">
        {[["home", "Home"], ["chat", "Chat"], ["photos", "Photos"], ["calendar", "Calendar"], ["checkin", "Check-in"], ["profile", "Profile"]].map(([id, label]) => (
          <button key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}><TabIcon id={id} /><span>{label}</span></button>
        ))}
      </nav>
    </main>
  );
}
