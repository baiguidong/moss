import * as React from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function ResourceTooltip({ title, details = [], children }: {
  title: string;
  details?: (string | undefined)[];
  children: React.ReactElement;
}) {
  return <Tooltip delayDuration={180}>
    <TooltipTrigger asChild>{children}</TooltipTrigger>
    <TooltipContent sideOffset={6} collisionPadding={10}
      className="z-[100] max-h-[min(50vh,22rem)] max-w-[min(24rem,calc(100vw-2rem))] overflow-y-auto whitespace-pre-wrap break-words text-left leading-relaxed">
      <div className="font-semibold">{title}</div>
      {details.map((line, i) => line && <div key={i}>{line}</div>)}
    </TooltipContent>
  </Tooltip>;
}
