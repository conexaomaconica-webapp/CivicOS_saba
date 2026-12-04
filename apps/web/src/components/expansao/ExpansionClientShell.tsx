'use client';

import { useEffect } from 'react';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';

export function ExpansionClientShell({ regionSlug }: { regionSlug: string }) {
  useEffect(() => {
    trackExpansionEvent('expansion_page_view', { region: regionSlug });
  }, [regionSlug]);

  return null;
}

