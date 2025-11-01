import React, { useEffect, useRef, useState } from 'react'
import io from 'socket.io-client'
import RoomForm from './components/RoomForm'
import HUD from './components/HUD'
import AudioMeter from './components/AudioMeter'

const SIGNALING_URL = import.meta.env.VITE_SIGNALING_URL || 'http://localhost:3001'
const ICE = [
  { urls: ['stun:stun.l.google.com:19302','stun:global.stun.twilio.com:3478'] },
  ...(import.meta.env.VITE_TURN_URL ? [{
    urls: import.meta.env.VITE_TURN_URL,
    username: import.meta.env.VITE_TURN_USER,
    credential: import.meta.env.VITE_TURN_PASS
  }] : [])
]

export default function App(){
  const [socket, setSocket] = useState(null)
  const [roomCode, setRoomCode] = useState(null)
  const [peers, setPeers] = useState({}) // id -> RTCPeerConnection
  const [remoteStreams, setRemoteStreams] = useState({}) // id -> MediaStream
  const [localStream, setLocalStream] = useState(null)
  const [speaking, setSpeaking] = useState(false)
  const [needUnlock, setNeedUnlock] = useState(false)
  const audioEls = useRef({}) // id -> HTMLAudioElement
  const pttRef = useRef(false)

  // Boot socket
  useEffect(() => {
    const s = io(SIGNALING_URL, { transports: ['websocket'] })
    setSocket(s)
    return () => s.disconnect()
  }, [])

  // Prepare local audio
  const getMic = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
        sampleRate: 48000,
        sampleSize: 16
      },
      video: false
    })
    // Mute initially for push‑to‑talk
    stream.getAudioTracks().forEach(t => t.enabled = false)
    setLocalStream(stream)
    return stream
  }

  // Global Spacebar PTT
  useEffect(() => {
    const down = (e) => {
      if (e.code === 'Space') { e.preventDefault(); pressToTalk(true) }
    }
    const up = (e) => {
      if (e.code === 'Space') { e.preventDefault(); pressToTalk(false) }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [localStream])

  // PTT handlers
  const pressToTalk = (down) => {
    if (!localStream) return
    pttRef.current = down
    localStream.getAudioTracks().forEach(t => t.enabled = down)
    setSpeaking(down)
  }

  // Create or join room
  const handleCreate = async () => {
    await (localStream || getMic())
    socket.emit('create-room', ({ ok, code }) => {
      if (ok) setRoomCode(code)
    })
  }

  const handleJoin = async (code) => {
    if (!code) return alert('Enter room code')
    await (localStream || getMic())
    socket.emit('join-room', { code }, async (res) => {
      if (!res.ok) return alert('Room not found')
      setRoomCode(res.code)
      // Make offers to existing peers
      for (const id of res.peers) {
        await createPeerConnection(id, true)
      }
    })
  }

  // Socket events
  useEffect(() => {
    if (!socket) return

    const onPeerJoined = async ({ socketId }) => {
      await createPeerConnection(socketId, true)
    }

    const onSignal = async ({ from, data }) => {
      let pc = peers[from]
      if (!pc) pc = await createPeerConnection(from, false)

      if (data.type === 'offer') {
        await pc.setRemoteDescription(data)
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        socket.emit('signal', { target: from, data: pc.localDescription })
      } else if (data.type === 'answer') {
        await pc.setRemoteDescription(data)
      } else if (data.candidate) {
        try { await pc.addIceCandidate(data) } catch {}
      }
    }

    const onPeerLeft = ({ socketId }) => {
      const pc = peers[socketId]
      if (pc) pc.close()
      setPeers(p => { const { [socketId]:_, ...rest } = p; return rest })
      setRemoteStreams(s => { const { [socketId]:_, ...rest } = s; return rest })
      const el = audioEls.current[socketId]
      if (el) delete audioEls.current[socketId]
    }

    socket.on('peer-joined', onPeerJoined)
    socket.on('signal', onSignal)
    socket.on('peer-left', onPeerLeft)

    return () => {
      socket.off('peer-joined', onPeerJoined)
      socket.off('signal', onSignal)
      socket.off('peer-left', onPeerLeft)
    }
  }, [socket, peers])

  // Create PeerConnection to id
  const createPeerConnection = async (id, isInitiator) => {
    const pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' })

    // Attach local track (no extra transceiver to avoid mismatched m-lines)
    const stream = localStream || await getMic()
    stream.getTracks().forEach(t => pc.addTrack(t, stream))

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) socket.emit('signal', { target: id, data: candidate })
    }

    pc.ontrack = (ev) => {
      const remote = ev.streams[0]
      setRemoteStreams(s => ({ ...s, [id]: remote }))
      // Autoplay unlock: try to play, if blocked show banner
      setTimeout(async () => {
        try {
          let el = audioEls.current[id]
          if (!el) {
            el = new Audio()
            el.autoplay = true
            el.playsInline = true
            audioEls.current[id] = el
            document.body.appendChild(el)
          }
          el.srcObject = remote
          await el.play()
        } catch (e) {
          setNeedUnlock(true)
        }
      }, 0)
    }

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce()
    }

    setPeers(p => ({ ...p, [id]: pc }))

    if (isInitiator) {
      const offer = await pc.createOffer({ offerToReceiveAudio: true })
      await pc.setLocalDescription(offer)
      socket.emit('signal', { target: id, data: pc.localDescription })
    }

    return pc
  }

  const unlockAudio = async () => {
    // Attempt to play all remote audio elements upon user gesture
    const els = Object.values(audioEls.current)
    for (const el of els) {
      try { await el.play() } catch {}
    }
    setNeedUnlock(false)
  }

  // Leave room cleanup
  const leave = () => {
    socket.emit('leave-room')
    Object.values(peers).forEach(pc => pc.close())
    setPeers({})
    setRemoteStreams({})
    setRoomCode(null)
  }

  if (!roomCode) {
    return (
      <div className="min-h-screen grid place-items-center bg-gradient-to-br from-ink to-[#1d0b25]">
        <RoomForm onCreate={handleCreate} onJoin={handleJoin} />
      </div>
    )
  }

  return (
    <div className="min-h-screen p-6 md:p-10 bg-gradient-to-br from-ink to-[#1d0b25]">
      <HUD roomCode={roomCode} peersCount={Object.keys(peers).length} />

      <div className="max-w-3xl mx-auto mt-16 grid gap-6">
        {needUnlock && (
          <div className="card border border-white/10">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold">Enable Sound</div>
                <div className="text-white/70 text-sm">Your browser blocked autoplay. Click to allow remote audio.</div>
              </div>
              <button className="btn-secondary" onClick={unlockAudio}>Enable</button>
            </div>
          </div>
        )}

        <div className="card">
          <h2 className="text-xl font-bold mb-2">Push‑to‑Talk</h2>
          <p className="text-white/70 mb-4">Hold to speak. Release to mute. (Spacebar works too)</p>
          <div className="flex items-center gap-4">
            <button
              className={`btn-primary ${speaking ? 'pulse' : ''}`}
              onMouseDown={() => pressToTalk(true)}
              onMouseUp={() => pressToTalk(false)}
              onTouchStart={(e)=>{e.preventDefault(); pressToTalk(true)}}
              onTouchEnd={()=>pressToTalk(false)}
            >🎙️ {speaking ? 'Live…' : 'Hold to Talk'}</button>
            <AudioMeter stream={localStream} speaking={speaking} />
          </div>
          <div className="mt-4 text-sm opacity-80">
            <span className="badge">OPUS 48 kHz</span>
            <span className="badge ml-2">AEC & NS on</span>
          </div>
        </div>

        <div className="card">
          <h3 className="font-semibold mb-3">People in Room</h3>
          <div className="grid gap-4">
            <div className="flex items-center gap-3">
              <span className="w-2 h-2 bg-neon rounded-full"/>
              <span>You (press‑to‑talk)</span>
            </div>
            {Object.entries(remoteStreams).map(([id, stream]) => (
              <RemoteAudio key={id} id={id} stream={stream} audioEls={audioEls} />
            ))}
          </div>
        </div>

        <div className="flex gap-3 justify-between">
          <div className="badge">Share code: <strong className="ml-1">{roomCode}</strong></div>
          <button className="btn-secondary" onClick={leave}>Leave</button>
        </div>
      </div>
    </div>
  )
}

function RemoteAudio({ id, stream, audioEls }){
  const ref = useRef(null)
  useEffect(() => {
    if (!ref.current || !stream) return
    ref.current.srcObject = stream
    ;(async () => { try { await ref.current.play() } catch {} })()
    audioEls.current[id] = ref.current
    return () => { if (audioEls.current[id]) delete audioEls.current[id] }
  }, [stream])
  return (
    <div className="flex items-center gap-3">
      <span className="w-2 h-2 bg-amber rounded-full"/>
      <div className="flex-1">
        <div className="text-sm opacity-80">Peer {id.slice(0,5)}</div>
        <audio ref={ref} autoPlay playsInline />
      </div>
    </div>
  )
}