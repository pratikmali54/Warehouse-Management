import React from 'react';
import { Plus, RefreshCw, Store } from 'lucide-react';
import {
  AppleButton,
  AppleInput,
  AppleModal,
  AppleSelect,
  SquircleCard,
  StatusText,
} from '../components/ui/AppleKit.tsx';
import { formatDateTime } from '../lib/format.ts';
import { connectChannelRecord, triggerChannelSyncRecord } from '../services/wmsService.ts';
import type {
  ChannelConnection,
  ChannelConnectionMode,
  Product,
  Tenant,
} from '../types/domain.ts';

const CHANNEL_META: Record<
  ChannelConnection['channelCode'],
  { title: string; apiStandard: string; note: string }
> = {
  shopify: {
    title: 'Shopify',
    apiStandard: 'Admin GraphQL API & Webhooks',
    note: 'Supports products, variants, inventory levels, orders & fulfilments.',
  },
  amazon: {
    title: 'Amazon',
    apiStandard: 'Selling Partner API (SP-API)',
    note: 'Supports listings, FBM/FBA separation, orders & settlement reports.',
  },
  flipkart: {
    title: 'Flipkart',
    apiStandard: 'Authorized Seller API',
    note: 'Supports listings, inventory push, order acknowledgement & dispatch.',
  },
  woocommerce: {
    title: 'WooCommerce',
    apiStandard: 'REST API v3 & Webhooks',
    note: 'Supports bidirectional product, stock, order & shipment sync.',
  },
  ebay: {
    title: 'eBay',
    apiStandard: 'Sell APIs & Notifications',
    note: 'Supports inventory, order fulfilment & return tracking.',
  },
  meesho: {
    title: 'Meesho',
    apiStandard: 'Conditional Partner API / CSV Fallback',
    note: 'Uses CSV order & catalog fallback in Data Management unless partner API access is approved.',
  },
  custom_api: {
    title: 'Custom Website / REST API',
    apiStandard: 'REST + HMAC Webhooks',
    note: 'Connect headless storefronts via scoped tenant API keys and custom field mapping.',
  },
};

export function ChannelsPage({
  tenant,
  uid,
  email,
  channels,
  products,
  onRefresh,
  onNotify,
  onNavigateDataImport,
}: {
  tenant: Tenant;
  uid: string;
  email: string;
  channels: ChannelConnection[];
  products: Product[];
  onRefresh: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info' | 'warning', title: string, message: string) => void;
  onNavigateDataImport: () => void;
}) {
  const [modalOpen, setModalOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [channelCode, setChannelCode] = React.useState<ChannelConnection['channelCode']>('shopify');
  const [storeName, setStoreName] = React.useState('');
  const [mode, setMode] = React.useState<ChannelConnectionMode>('sandbox_adapter');

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await connectChannelRecord({
        tenant,
        currentCount: channels.length,
        uid,
        email,
        channelCode,
        storeName,
        mode,
      });
      onNotify('success', 'Channel Connected', `${CHANNEL_META[channelCode].title} store added.`);
      setModalOpen(false);
      setStoreName('');
      await onRefresh();
    } catch (err) {
      onNotify('danger', 'Connection Blocked', err instanceof Error ? err.message : 'Limit reached');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#737784] dark:text-[#949BAE]">
          Connected adapters: <span className="font-mono-tabular font-semibold text-[#171923] dark:text-[#F1F3F9]">{channels.length} / {tenant.maxChannels}</span> · Development sandbox adapters & CSV fallbacks are clearly labeled.
        </div>
        <AppleButton size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="w-3.5 h-3.5" />
          Connect Sales Channel
        </AppleButton>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {channels.map((ch) => {
          const meta = CHANNEL_META[ch.channelCode];
          return (
            <SquircleCard key={ch.id} className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-[#737784] dark:text-[#949BAE]">
                      {meta.title} · {meta.apiStandard}
                    </div>
                    <h4 className="font-display text-base font-semibold text-[#171923] dark:text-[#F1F3F9] mt-0.5">
                      {ch.storeName}
                    </h4>
                  </div>
                  <StatusText
                    tone={
                      ch.status === 'connected'
                        ? 'success'
                        : ch.status === 'pending_approval'
                          ? 'warning'
                          : 'danger'
                    }
                    label={ch.status.toUpperCase()}
                  />
                </div>
                <p className="mt-2 text-xs text-[#737784] dark:text-[#949BAE]">{meta.note}</p>
                <div className="mt-4 pt-3 border-t border-[#E8EAF0] dark:border-[#232838] text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#737784]">Adapter Mode</span>
                    <span className="font-mono-tabular font-medium">{ch.mode}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#737784]">Mapped SKUs</span>
                    <span className="font-mono-tabular font-medium">{ch.mappedSkusCount} / {products.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#737784]">Last Sync</span>
                    <span className="text-[11px]">{formatDateTime(ch.updatedAt)}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2">
                {ch.mode === 'csv_fallback' ? (
                  <AppleButton size="sm" variant="secondary" className="w-full" onClick={onNavigateDataImport}>
                    Open CSV Order Import
                  </AppleButton>
                ) : (
                  <AppleButton
                    size="sm"
                    variant="secondary"
                    className="w-full"
                    onClick={async () => {
                      await triggerChannelSyncRecord({
                        tenantId: tenant.id,
                        uid,
                        email,
                        channel: ch,
                        mappedCount: products.length,
                      });
                      onNotify('info', 'Channel Synced', `Pushed ${products.length} SKU inventory balances to ${ch.storeName}.`);
                      await onRefresh();
                    }}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Sync Inventory & SKUs
                  </AppleButton>
                )}
              </div>
            </SquircleCard>
          );
        })}

        {channels.length === 0 && (
          <SquircleCard className="md:col-span-2 xl:col-span-3 text-center py-12">
            <Store className="w-6 h-6 text-[#737784] mx-auto mb-2" />
            <div className="text-sm font-medium text-[#171923] dark:text-[#F1F3F9]">No channels connected</div>
            <p className="text-xs text-[#737784] mt-1">
              Connect Amazon, Flipkart, Shopify, WooCommerce, eBay, Meesho (CSV fallback), or Custom REST API.
            </p>
          </SquircleCard>
        )}
      </div>

      <AppleModal open={modalOpen} onClose={() => setModalOpen(false)} title="Connect Sales Channel Adapter" subtitle="Authorize official API connector or CSV fallback workflow">
        <form onSubmit={handleConnect} className="space-y-4">
          <AppleSelect
            label="Marketplace Platform"
            value={channelCode}
            onChange={(e) => {
              const code = e.target.value as ChannelConnection['channelCode'];
              setChannelCode(code);
              if (code === 'meesho') setMode('csv_fallback');
            }}
            options={[
              { value: 'shopify', label: 'Shopify (Admin GraphQL)' },
              { value: 'amazon', label: 'Amazon (SP-API)' },
              { value: 'flipkart', label: 'Flipkart (Seller API)' },
              { value: 'woocommerce', label: 'WooCommerce (REST v3)' },
              { value: 'ebay', label: 'eBay (Sell APIs)' },
              { value: 'meesho', label: 'Meesho (Conditional / CSV Fallback)' },
              { value: 'custom_api', label: 'Custom Storefront REST API' },
            ]}
          />
          <AppleInput label="Store / Account Label" required value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Meridian Flagship Store" />
          <AppleSelect
            label="Integration Mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as ChannelConnectionMode)}
            options={[
              { value: 'sandbox_adapter', label: 'Sandbox Test Adapter (Development)' },
              { value: 'csv_fallback', label: 'CSV Import / Export Fallback' },
              { value: 'oauth_api', label: 'Partner OAuth API (Requires Credentials)' },
            ]}
          />
          <div className="flex justify-end gap-2 pt-2">
            <AppleButton variant="secondary" onClick={() => setModalOpen(false)}>Cancel</AppleButton>
            <AppleButton type="submit" disabled={busy}>{busy ? 'Connecting...' : 'Save Connector'}</AppleButton>
          </div>
        </form>
      </AppleModal>
    </div>
  );
}
