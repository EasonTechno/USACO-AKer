import React, { useEffect, useRef } from 'react';
import { ScrollableArea } from '@astryxdesign/core/ScrollableArea';
import { Text } from '@astryxdesign/core/Text';

const CLS = { ok: 'ok', err: 'err', warn: 'warn', dim: 'dim', cmd: 'cmd', acc: 'acc', user: 'user' };

export default function Terminal({ lines, className }) {
  const ref = useRef(null);
  const safe = Array.isArray(lines) ? lines : [];

  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  });

  return (
    <ScrollableArea
      ref={ref}
      label="Agent execution log"
      className={`terminal ${className || ''}`.trim()}
      paddingBlock={2}
      paddingInline={3}
    >
      {safe.length === 0 ? (
        <div className="term-line dim">
          <Text type="code" size="sm" color="inherit">— 暂无输出 —</Text>
        </div>
      ) : (
        safe.map((line, index) => (
          <div key={line.id ?? index} className={`term-line ${CLS[line?.t] || ''}`}>
            <Text type="code" size="sm" color="inherit">
              {typeof line === 'string' ? line : line.s}
            </Text>
          </div>
        ))
      )}
    </ScrollableArea>
  );
}
