/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { motion } from 'motion/react';

interface WaveformLoadingProps {
  message?: string;
}

export default function WaveformLoading({ message = "Synchronizing room states..." }: WaveformLoadingProps) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#050508] backdrop-blur-md">
      {/* Atmospheric Background Glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-purple-900/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-blue-900/20 rounded-full blur-3xl pointer-events-none" />

      {/* Modern liquid bubble water wave bottle */}
      <div className="relative w-48 h-48 mb-8 flex items-center justify-center">
        {/* Outer glowing glass ring */}
        <div className="absolute inset-0 rounded-full border border-white/10 shadow-[0_0_25px_rgba(168,85,247,0.15)] bg-slate-950/40 backdrop-blur-sm" />

        {/* Liquid wave container */}
        <div className="relative w-40 h-40 rounded-full overflow-hidden flex items-center justify-center bg-[#050508]">
          
          {/* Moving liquid water */}
          <div className="absolute bottom-0 left-0 right-0 h-2/3 bg-gradient-to-t from-purple-600 to-blue-500 rounded-b-full">
            {/* Liquid wave 1 */}
            <motion.div 
              className="absolute -top-12 left-[-100px] w-[400px] h-[400px] bg-slate-950 rounded-[42%] pointer-events-none"
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 10, ease: "linear" }}
            />
            {/* Liquid wave 2 (overlapping for fluid depth) */}
            <motion.div 
              className="absolute -top-[52px] left-[-150px] w-[400px] h-[400px] bg-slate-950/80 rounded-[40%] pointer-events-none"
              animate={{ rotate: -360 }}
              transition={{ repeat: Infinity, duration: 12, ease: "linear" }}
            />
          </div>

          {/* Liquid bubbles floating up */}
          <div className="absolute inset-0">
            {[...Array(6)].map((_, i) => (
              <motion.div
                key={i}
                className="absolute w-2 h-2 rounded-full bg-purple-300/40"
                style={{
                  left: `${20 + i * 15}%`,
                  bottom: '10%',
                }}
                animate={{
                  y: [-20, -130],
                  x: [0, Math.sin(i) * 15, 0],
                  scale: [1, 1.4, 0.8],
                  opacity: [0, 0.8, 0],
                }}
                transition={{
                  repeat: Infinity,
                  duration: 3 + (i % 3),
                  delay: i * 0.4,
                  ease: "easeInOut",
                }}
              />
            ))}
          </div>

          {/* Ambient inner pulse */}
          <motion.div 
            className="absolute z-10 w-8 h-8 rounded-full border border-purple-400/30"
            animate={{ scale: [1, 2, 1], opacity: [0.2, 0.8, 0.2] }}
            transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}
          />
        </div>
      </div>

      {/* Elegant Typography */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="text-center px-4"
      >
        <h3 className="text-xl font-sans font-semibold tracking-tight text-white mb-2">
          {message}
        </h3>
        <p className="text-xs font-mono text-purple-400 tracking-widest uppercase animate-pulse">
          Lizon Sound System Active
        </p>
      </motion.div>
    </div>
  );
}
