"use client";

import { ChevronDown } from "lucide-react";
import { useApp } from "@/lib/context";

export default function HelpPage() {
  const { dict } = useApp();
  const help = dict.help;

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="font-serif text-2xl font-bold text-tx">{help.title}</h1>
      <div className="divide-y divide-line rounded-xl border border-line bg-s1">
        {Object.entries(help.topics).map(([id, group]) => {
          const questions = Object.values(group.questions);
          if (id === "account") {
            questions.unshift({ question: help.q1, answer: help.a1 });
            questions.push({ question: help.q2, answer: help.a2 });
          }
          return (
            <details key={id} className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold hover:bg-s2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vi [&::-webkit-details-marker]:hidden">
                {group.title}
                <ChevronDown aria-hidden="true" size={16} className="shrink-0 text-mu group-open:rotate-180" />
              </summary>
              <dl className="space-y-3 px-4 pb-4 text-sm">
                {questions.map(({ question, answer }) => (
                  <div key={question}>
                    <dt className="font-semibold text-tx">{question}</dt>
                    <dd className="mt-1 leading-relaxed text-mu">{answer}</dd>
                  </div>
                ))}
              </dl>
            </details>
          );
        })}
      </div>
    </div>
  );
}
