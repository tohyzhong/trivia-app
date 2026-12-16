import { useEffect, useRef } from "react";
import type { ChatMessage } from "../../../types/lobby";

// A reader this close to the bottom counts as at the bottom.
const AT_BOTTOM_PX = 8;

/** A new message pulls the list down only for a reader who is already at the bottom. */
export const useChatScroll = (chatMessages: ChatMessage[]) => {
  const listRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const noteScroll = () => {
    const list = listRef.current;
    if (list) {
      atBottom.current =
        list.scrollHeight - list.scrollTop - list.clientHeight <= AT_BOTTOM_PX;
    }
  };
  useEffect(() => {
    const list = listRef.current;
    if (list && atBottom.current) list.scrollTop = list.scrollHeight;
  }, [chatMessages]);
  // The list changes height (the score panel comes and goes) without a scroll event.
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(noteScroll);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);
  // The next message is shown even to a reader who had scrolled up.
  const followNext = () => {
    atBottom.current = true;
  };

  return { listRef, noteScroll, followNext };
};
