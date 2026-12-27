import React from 'react';
import NeedListClientView from '@/components/need-list/NeedListClientView';
import { getNeedListData } from '@/lib/actions/needList';

export const revalidate = 0;

export default async function NeedListPage() {
  const { items, suggestions, categories, vendors, error } = await getNeedListData();

  return (
    <NeedListClientView
      initialItems={items}
      suggestions={suggestions}
      categories={categories}
      vendors={vendors}
      initialError={error ?? null}
    />
  );
}
