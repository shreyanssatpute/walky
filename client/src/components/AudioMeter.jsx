import React, { useEffect, useRef, useState } from 'react'

export default function AudioMeter({ stream, speaking }) {
  const canvasRef = useRef(null)
  const [level, setLevel] = useState(0)

  useEffect(() => {
    if (!stream) return
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)()
    const source = audioCtx.createMediaStreamSource(stream)
    const analyser = audioCtx.createAnalyser()
    analyser.fftSize = 512
    source.connect(analyser)
    const data = new Uint8Array(analyser.frequencyBinCount)

    let raf
    const tick = () => {
      analyser.getByteTimeDomainData(data)
      let peak = 0
      for (let i=0;i<data.length;i++) {
        const v = Math.abs(data[i]-128)
        if (v>peak) peak=v
      }
      setLevel(peak/128)
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => { cancelAnimationFrame(raf); source.disconnect(); audioCtx.close() }
  }, [stream])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const w = canvas.width = canvas.offsetWidth
    const h = canvas.height = 12
    ctx.clearRect(0,0,w,h)
    ctx.fillStyle = speaking ? '#68f7cf' : '#ff3fa4'
    ctx.fillRect(0,0, Math.max(4, w*level), h)
  }, [level, speaking])

  return <div className="w-full h-3 bg-white/10 rounded-full overflow-hidden"><canvas ref={canvasRef} className="w-full h-full"/></div>
}