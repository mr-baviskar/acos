import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Sparkles,
  X,
  Send,
  RotateCcw,
  Bot,
  ExternalLink,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';

export interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  timestamp: string;
  suggestedFollowups?: string[];
  isFallback?: boolean;
}

interface FloatingSalesChatProps {
  onOpenConsole?: () => void;
}

const STORAGE_KEY = 'aravanta_ai_support_chat_v1';

const INITIAL_MESSAGE: ChatMessage = {
  id: 'welcome-initial',
  sender: 'bot',
  text: 'Hello. Ask a question about Aravanta Cloud OS. Verify important details in the platform documentation.',
  timestamp: '',
  suggestedFollowups: ['Where can I find the CLI Guide?', 'Where can I see the service catalog?'],
};

/**
 * Parses markdown bold (**text**), code blocks, and list items into clean JSX.
 * Automatically strips any unicode emojis to adhere strictly to the no-emoji requirement.
 */
function renderFormattedMessage(text: string) {
  // Strip any emoji characters (including flags, symbols, pictographs)
  const noEmojiText = text.replace(
    /([\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF])/g,
    ''
  );

  const lines = noEmojiText.split('\n');

  return (
    <div className="space-y-1.5">
      {lines.map((line, lineIdx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={lineIdx} className="h-1" />;
        }

        const isBullet = trimmed.startsWith('•') || trimmed.startsWith('-');
        const cleanContent = isBullet ? trimmed.replace(/^[•-]\s*/, '') : line;

        // Split on **bold** chunks
        const segments = cleanContent.split(/(\*\*[^*]+\*\*)/g);

        const renderedSegments = segments.map((seg, segIdx) => {
          if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
            return (
              <strong key={segIdx} className="font-semibold text-slate-900 dark:text-white">
                {seg.slice(2, -2)}
              </strong>
            );
          }
          if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
            return (
              <code
                key={segIdx}
                className="font-mono text-[11px] px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-brandGold-700 dark:text-brandGold-400"
              >
                {seg.slice(1, -1)}
              </code>
            );
          }
          return seg;
        });

        if (isBullet) {
          return (
            <div key={lineIdx} className="flex items-start gap-2 pl-0.5 text-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-brandGold-500 mt-1.5 shrink-0" />
              <span className="flex-1 leading-relaxed">{renderedSegments}</span>
            </div>
          );
        }

        return (
          <p key={lineIdx} className="leading-relaxed">
            {renderedSegments}
          </p>
        );
      })}
    </div>
  );
}

export const FloatingSalesChat: React.FC<FloatingSalesChatProps> = ({ onOpenConsole }) => {
  const reduceMotion = useReducedMotion();
  const [isOpen, setIsOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Failed to load chat history from sessionStorage', e);
    }
    return [INITIAL_MESSAGE];
  });

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch (e) {
      console.warn('Failed to persist chat messages to sessionStorage', e);
    }
  }, [messages]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth' });
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen, messages, isTyping, reduceMotion]);

  const handleClearChat = () => {
    setMessages([
      {
        ...INITIAL_MESSAGE,
        id: `welcome-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const getGroundedFallbackResponse = (): { reply: string; followups: string[]; isFallback: boolean } => {
    return {
      reply: 'I could not verify an answer right now. Please check the relevant platform documentation or account-specific console page.',
      followups: [],
      isFallback: true,
    };
  };

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text || isTyping) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputText('');
    setIsTyping(true);

    let reply = '';
    let followups: string[] = [];
    let isFallback = false;

    try {
      const response = await apiFetch<{
        reply?: string;
        suggested_followups?: string[];
        is_fallback?: boolean;
      }>('/api/v1/ai/copilot/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          tab_context: 'landing',
        }),
        skipRetry: true,
      });

      if (response && response.reply) {
        reply = response.reply;
        followups = response.suggested_followups || [];
        isFallback = !!response.is_fallback;
      } else {
        const fallback = getGroundedFallbackResponse();
        reply = fallback.reply;
        followups = fallback.followups;
        isFallback = fallback.isFallback;
      }
    } catch {
      const fallback = getGroundedFallbackResponse();
      reply = fallback.reply;
      followups = fallback.followups;
      isFallback = fallback.isFallback;
    } finally {
      setIsTyping(false);
      const botMessage: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: 'bot',
        text: reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        suggestedFollowups: followups.length > 0 ? followups : undefined,
        isFallback,
      };
      setMessages((prev) => [...prev, botMessage]);
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 font-sans">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 15 }}
            transition={reduceMotion ? { duration: 0 } : { type: 'spring', damping: 25, stiffness: 350 }}
            className="absolute bottom-16 right-0 w-[calc(100vw-2rem)] sm:w-[410px] max-w-[420px] h-[560px] max-h-[82vh] bg-white dark:bg-brandObsidian-950 border border-slate-200 dark:border-brandObsidian-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-900 dark:text-slate-100 transition-colors"
          >
            {/* Header: White/Light surface with dark mode support */}
            <div className="px-4 py-3.5 bg-slate-50 dark:bg-brandObsidian-900 border-b border-slate-200 dark:border-brandObsidian-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <div className="w-9 h-9 rounded-xl bg-brandGold-500/15 dark:bg-brandGold-500/20 border border-brandGold-500/30 flex items-center justify-center text-brandGold-700 dark:text-brandGold-400 shadow-xs">
                    <Bot className="w-5 h-5" />
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white tracking-wide">
                      Aravanta AI Support
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Responses may need verification
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={handleClearChat}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  title="Clear conversation"
                  aria-label="Clear chat"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setIsOpen(false)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  aria-label="Close chat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Message Body: Light background, adaptive dark */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5 text-xs bg-slate-50/50 dark:bg-brandObsidian-950/60">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.sender === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] p-3.5 rounded-2xl leading-relaxed ${
                      msg.sender === 'user'
                        ? 'bg-brandGold-500 text-brandObsidian-950 font-medium rounded-tr-xs shadow-xs'
                        : 'bg-white dark:bg-brandObsidian-900 border border-slate-200 dark:border-brandObsidian-700 text-slate-800 dark:text-slate-200 rounded-tl-xs shadow-xs'
                    }`}
                  >
                    {renderFormattedMessage(msg.text)}
                  </div>

                  {msg.timestamp && (
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono mt-1 px-1">
                      {msg.timestamp}
                    </span>
                  )}

                  {/* Suggestions and action buttons */}
                  {msg.sender === 'bot' && (
                    <div className="mt-2 space-y-2 w-full">
                      {msg.suggestedFollowups && msg.suggestedFollowups.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {msg.suggestedFollowups.map((suggestion, idx) => (
                            <button
                              key={idx}
                              onClick={() => handleSend(suggestion)}
                              className="min-h-11 text-[11px] font-mono px-3 py-2 rounded-full border border-slate-200 dark:border-brandObsidian-700 bg-white dark:bg-brandObsidian-900 hover:border-brandGold-500 hover:bg-brandGold-50/50 dark:hover:bg-brandGold-500/10 text-slate-700 dark:text-slate-300 hover:text-brandGold-700 dark:hover:text-brandGold-400 transition-all text-left cursor-pointer flex items-center gap-1 shadow-2xs"
                            >
                              <Sparkles className="w-2.5 h-2.5 text-brandGold-500 shrink-0" />
                              <span>{suggestion}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.isFallback && (
                        <div className="flex items-center gap-2 pt-1.5">
                          {onOpenConsole && (
                            <button
                              onClick={onOpenConsole}
                              className="inline-flex min-h-11 items-center gap-1 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-all cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                              <span>Open Console</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {isTyping && (
                <div className="flex items-center gap-2 p-3 bg-white dark:bg-brandObsidian-900 border border-slate-200 dark:border-brandObsidian-700 rounded-2xl rounded-tl-xs max-w-[100px] shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-brandGold-500 animate-bounce motion-reduce:animate-none" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 rounded-full bg-brandGold-500 animate-bounce motion-reduce:animate-none" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 rounded-full bg-brandGold-500 animate-bounce motion-reduce:animate-none" style={{ animationDelay: '300ms' }} />
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Input form: White theme, dark adaptive */}
            <div className="p-3 bg-white dark:bg-brandObsidian-950 border-t border-slate-200 dark:border-brandObsidian-800 shrink-0">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="flex items-center gap-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Ask a question"
                  disabled={isTyping}
                  className="flex-1 px-3.5 py-2.5 bg-slate-50 dark:bg-brandObsidian-900 border border-slate-300 dark:border-brandObsidian-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-brandGold-500 transition-colors"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim() || isTyping}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-brandGold-500 hover:bg-brandGold-600 text-brandObsidian-950 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-xs cursor-pointer shrink-0 font-bold"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
              <div className="flex items-center justify-between mt-2 px-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                <span>Verify important details in the documentation</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Trigger Bubble: White surface with gold accent */}
      <motion.button
        whileHover={reduceMotion ? undefined : { scale: 1.05 }}
        whileTap={reduceMotion ? undefined : { scale: 0.95 }}
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2.5 px-4 py-3 bg-white dark:bg-brandObsidian-900 text-slate-900 dark:text-white font-bold text-xs rounded-full shadow-xl border border-slate-200 dark:border-brandObsidian-700 hover:border-brandGold-500 transition-all cursor-pointer group"
        aria-label="AI Cloud Assistant"
      >
        <div className="relative">
          <div className="w-7 h-7 rounded-full bg-brandGold-500/15 border border-brandGold-500/40 flex items-center justify-center text-brandGold-700 dark:text-brandGold-400 shadow-xs">
            <Sparkles className="w-3.5 h-3.5 group-hover:rotate-12 transition-transform" />
          </div>
        </div>
        <div className="flex flex-col text-left">
          <span className="leading-tight text-slate-900 dark:text-white font-semibold">AI Support</span>
          <span className="text-[10px] text-brandGold-700 dark:text-brandGold-400 font-mono font-medium">Ask a question</span>
        </div>
      </motion.button>
    </div>
  );
};
