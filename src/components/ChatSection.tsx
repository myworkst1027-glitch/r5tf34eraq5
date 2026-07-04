/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Send, Smile, User2, MessageCircle, Volume2 } from 'lucide-react';
import { ChatMessage, User } from '../types.js';

interface ChatSectionProps {
  chat: ChatMessage[];
  users: User[];
  typingUsers: { [key: string]: string };
  onSendMessage: (text: string) => void;
  onTypingStatus: (isTyping: boolean) => void;
  currentUsername: string;
}

const QUICK_EMOJIS = ['🔥', '❤️', '👍', '🎉', '🎵', '😮', '👏', '🙌'];

export default function ChatSection({
  chat,
  users,
  typingUsers,
  onSendMessage,
  onTypingStatus,
  currentUsername
}: ChatSectionProps) {
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, [chat]);

  // Handle typing debounce state
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    
    if (!isTyping) {
      setIsTyping(true);
      onTypingStatus(true);
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      onTypingStatus(false);
    }, 2000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    onSendMessage(inputText.trim());
    setInputText('');
    
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    setIsTyping(false);
    onTypingStatus(false);
  };

  const handleEmojiClick = (emoji: string) => {
    onSendMessage(emoji);
  };

  // Convert typingUsers map to readable text
  const getTypingText = () => {
    const activeTypers = Object.values(typingUsers);
    if (activeTypers.length === 0) return '';
    if (activeTypers.length === 1) return `${activeTypers[0]} is typing...`;
    if (activeTypers.length === 2) return `${activeTypers[0]} and ${activeTypers[1]} are typing...`;
    return 'Several people are typing...';
  };

  return (
    <div className="flex flex-col h-full bg-white/5 border border-white/10 rounded-2xl overflow-hidden backdrop-blur-xl">
      {/* Chat header */}
      <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3 bg-black/20">
        <MessageCircle className="w-4 h-4 text-purple-400" />
        <h3 className="text-sm font-semibold tracking-wider uppercase text-slate-200">Live Lounge Chat</h3>
        <span className="text-[10px] bg-purple-400/10 text-purple-400 px-1.5 py-0.5 rounded-full font-mono ml-auto">
          {chat.filter(m => m.type === 'user').length} Msg
        </span>
      </div>

      {/* Messages Feed */}
      <div 
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-thin scrollbar-thumb-white/10"
      >
        <AnimatePresence initial={false}>
          {chat.map((msg) => {
            const isSystem = msg.type === 'system';
            const isMe = msg.sender === currentUsername;

            if (isSystem) {
              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center justify-center"
                >
                  <p className="text-[10px] font-mono text-purple-400/70 bg-purple-500/5 border border-purple-500/10 rounded-full px-3 py-1">
                    {msg.text}
                  </p>
                </motion.div>
              );
            }

            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex flex-col max-w-[85%] ${isMe ? 'ml-auto items-end' : 'mr-auto items-start'}`}
              >
                {/* Sender name */}
                {!isMe && (
                  <span className="text-[10px] font-mono text-slate-400 mb-1 ml-1 flex items-center gap-1">
                    <User2 className="w-2.5 h-2.5" />
                    {msg.sender}
                  </span>
                )}
                {/* Chat bubble */}
                <div 
                  className={`px-3 py-2 rounded-2xl text-sm ${
                    isMe 
                      ? 'bg-gradient-to-r from-purple-600 to-blue-500 text-white rounded-tr-none shadow-[0_2px_10px_rgba(168,85,247,0.15)]' 
                      : 'bg-white/5 border border-white/5 text-slate-200 rounded-tl-none'
                  }`}
                >
                  <p className="break-words whitespace-pre-wrap">{msg.text}</p>
                </div>
                {/* Timestamp */}
                <span className="text-[8px] font-mono text-slate-500 mt-1 mr-1">
                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Typing Indicator */}
      <div className="h-5 px-4 text-xs font-mono text-purple-400/70 italic flex items-center">
        {getTypingText()}
      </div>

      {/* Quick Emoji Reaction Tray */}
      <div className="flex justify-between items-center gap-1 px-3 py-1 border-t border-white/5 bg-black/10">
        <span className="text-[9px] font-mono uppercase text-slate-500">React:</span>
        <div className="flex-1 flex justify-around overflow-x-auto py-1 scrollbar-none">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => handleEmojiClick(emoji)}
              className="text-sm hover:scale-125 hover:bg-white/5 p-1 rounded-lg transition-transform active:scale-95 cursor-pointer"
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>

      {/* Text input form */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-white/10 bg-black/30 flex gap-2">
        <input
          type="text"
          value={inputText}
          onChange={handleInputChange}
          placeholder="Send a message to the room..."
          maxLength={150}
          className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-500/50 transition-all shadow-inner"
        />
        <button
          type="submit"
          className="bg-gradient-to-r from-purple-600 to-blue-500 hover:from-purple-500 hover:to-blue-400 text-white rounded-xl px-3.5 flex items-center justify-center transition-all cursor-pointer active:scale-95"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
