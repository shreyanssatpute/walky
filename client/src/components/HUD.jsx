import React from 'react'

export default function HUD({ roomCode, peersCount }) {
  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 flex gap-3 items-center">
      <span className="badge">🎮 Room <strong className="ml-1">{roomCode}</strong></span>
      <span className="badge">👥 {peersCount+1} online</span>
    </div>
  )
}