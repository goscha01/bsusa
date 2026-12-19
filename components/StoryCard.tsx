import React from 'react';
import { Quote } from 'lucide-react';
import { describeStory, type Story } from '../lib/stories';

export default function StoryCard({
  story,
  locale,
  anonymousLabel,
}: {
  story: Story;
  locale: 'en' | 'ru' | 'es';
  anonymousLabel: string;
}) {
  const content = describeStory(story, locale);
  const body = content.displayBody || '';
  const attribution = content.displayAttribution || '';
  const title = content.displayTitle || '';

  return (
    <article className="h-full bg-white border border-line rounded-2xl p-6 md:p-7 flex gap-4 flex-col md:flex-row">
      {story.hasPhoto && story.photoUrl ? (
        // External hosted derivative. Static export → plain <img>.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={story.photoUrl}
          alt=""
          aria-hidden="true"
          className="w-full md:w-[140px] h-[140px] rounded-xl object-cover shrink-0 bg-mist"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : null}
      <div className="flex flex-col gap-3 min-w-0">
        {title && <h3 className="text-[20px] font-extrabold tracking-tight text-navy leading-snug">{title}</h3>}
        <div className="flex gap-2">
          <Quote className="w-5 h-5 text-red shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-[15px] leading-relaxed text-ink whitespace-pre-wrap">{body}</p>
        </div>
        <div className="text-[12px] uppercase tracking-wider font-bold text-slate/80 mt-auto">
          {attribution ? `— ${attribution}` : `— ${anonymousLabel}`}
        </div>
      </div>
    </article>
  );
}
