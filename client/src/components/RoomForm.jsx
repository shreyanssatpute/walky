import React, { useState } from 'react'

export default function RoomForm({ onCreate, onJoin }) {
  const [code, setCode] = useState('')

  return (
    <div className="max-w-xl mx-auto text-center">
      <h1 className="text-4xl md:text-5xl font-black mb-4">Walky<span className="text-neon">Taky</span></h1>
      <p className="text-white/80 mb-8">Create a room or join with a code. Push‑to‑talk for crispy, low‑latency voice.</p>

      <div className="grid gap-4 md:grid-cols-2">
        <button className="btn-primary" onClick={onCreate}>🚀 Create Room</button>
        <div className="card flex gap-2 items-center">
          <input className="input" placeholder="Enter code" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} />
          <button className="btn-secondary" onClick={()=>onJoin(code)}>Join</button>
        </div>
      </div>

      <div className="mt-8 text-sm opacity-80">
        <p>Tip: Share the code with friends. Use headphones for best echo cancellation.</p>
      </div>
    </div>
  )
}