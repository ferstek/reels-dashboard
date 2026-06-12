// Meta Ads MCP Server — Tienda Ballerina
// Cuenta: act_742922769452034

const META_API_BASE = 'https://graph.facebook.com/v21.0';
const AD_ACCOUNT = 'act_742922769452034';

// ─── Meta API ────────────────────────────────────────────────────────────────

async function metaFetch(path, params = {}) {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) throw new Error('META_ACCESS_TOKEN no configurado en las variables de entorno de Vercel');

  const url = new URL(`${META_API_BASE}${path}`);
  url.searchParams.set('access_token', token);
  for (const [k, v] of Object.entries(params)) {
    if (v != null) url.searchParams.set(k, String(v));
  }

  const res = await fetch(url.toString());
  const data = await res.json();

  if (data.error) {
    throw new Error(`Meta API: ${data.error.message} (tipo: ${data.error.type}, código: ${data.error.code})`);
  }

  return data;
}

function enrichWithROAS(rows) {
  return rows.map(row => {
    let purchaseValue = 0;
    let purchases = 0;
    const purchaseTypes = ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase'];

    for (const av of row.action_values || []) {
      if (purchaseTypes.includes(av.action_type)) purchaseValue += parseFloat(av.value || 0);
    }
    for (const a of row.actions || []) {
      if (purchaseTypes.includes(a.action_type)) purchases += parseInt(a.value || 0, 10);
    }

    const spend = parseFloat(row.spend || 0);
    const roas = spend > 0 ? parseFloat((purchaseValue / spend).toFixed(2)) : 0;
    return { ...row, roas, purchase_value_ars: parseFloat(purchaseValue.toFixed(2)), purchases };
  });
}

// ─── Tool definitions ────────────────────────────────────────────────────────

const TOOLS = [
  {
    name: 'get_campaigns',
    description: 'Lista las campañas de Tienda Ballerina con estado, objetivo y presupuesto',
    inputSchema: {
      type: 'object',
      properties: {
        status_filter: {
          type: 'string',
          enum: ['ACTIVE', 'PAUSED', 'ALL'],
          default: 'ALL',
          description: 'ACTIVE = solo activas, PAUSED = solo pausadas, ALL = todas',
        },
      },
    },
  },
  {
    name: 'get_campaign_insights',
    description: 'Métricas de rendimiento por campaña: spend, impresiones, clicks, CTR, CPC, CPM, ROAS, conversiones. Soporta filtro por campaña y rango de fechas.',
    inputSchema: {
      type: 'object',
      properties: {
        campaign_id: {
          type: 'string',
          description: 'ID de campaña específica (opcional; si se omite muestra todas las campañas)',
        },
        date_preset: {
          type: 'string',
          enum: ['today', 'yesterday', 'last_7d', 'last_14d', 'last_30d', 'last_90d', 'this_month', 'last_month'],
          default: 'last_30d',
          description: 'Período predefinido (se ignora si se pasan since/until)',
        },
        since: { type: 'string', description: 'Fecha inicio YYYY-MM-DD' },
        until: { type: 'string', description: 'Fecha fin YYYY-MM-DD' },
      },
    },
  },
  {
    name: 'get_adsets',
    description: 'Lista los ad sets de una campaña o de toda la cuenta con presupuesto, estado y objetivo de optimización',
    inputSchema: {
      type: 'object',
      properties: {
        campaign_id: {
          type: 'string',
          description: 'ID de campaña para filtrar ad sets (opcional)',
        },
        status_filter: {
          type: 'string',
          enum: ['ACTIVE', 'PAUSED', 'ALL'],
          default: 'ALL',
        },
      },
    },
  },
  {
    name: 'get_ad_insights',
    description: 'Métricas a nivel de ad individual: spend, clicks, CTR, CPC, ROAS',
    inputSchema: {
      type: 'object',
      properties: {
        campaign_id: { type: 'string', description: 'ID de campaña (opcional)' },
        adset_id: { type: 'string', description: 'ID de ad set (opcional, más específico que campaign_id)' },
        date_preset: {
          type: 'string',
          enum: ['today', 'yesterday', 'last_7d', 'last_14d', 'last_30d', 'this_month', 'last_month'],
          default: 'last_30d',
        },
        since: { type: 'string', description: 'Fecha inicio YYYY-MM-DD' },
        until: { type: 'string', description: 'Fecha fin YYYY-MM-DD' },
      },
    },
  },
  {
    name: 'get_account_summary',
    description: 'Resumen general de la cuenta publicitaria: spend total, ROAS, impresiones, clicks, alcance del período. También muestra datos de la cuenta (moneda, estado, saldo).',
    inputSchema: {
      type: 'object',
      properties: {
        date_preset: {
          type: 'string',
          enum: ['today', 'yesterday', 'last_7d', 'last_14d', 'last_30d', 'last_90d', 'this_month', 'last_month'],
          default: 'last_30d',
        },
        since: { type: 'string', description: 'Fecha inicio YYYY-MM-DD' },
        until: { type: 'string', description: 'Fecha fin YYYY-MM-DD' },
      },
    },
  },
];

// ─── Tool implementations ────────────────────────────────────────────────────

async function callTool(name, args = {}) {
  switch (name) {

    case 'get_campaigns': {
      const { status_filter = 'ALL' } = args;
      const statuses = status_filter === 'ALL'
        ? ['ACTIVE', 'PAUSED', 'ARCHIVED', 'CAMPAIGN_PAUSED', 'DELETED']
        : [status_filter];
      const data = await metaFetch(`/${AD_ACCOUNT}/campaigns`, {
        fields: 'id,name,status,effective_status,objective,daily_budget,lifetime_budget,budget_remaining,start_time,stop_time,created_time',
        effective_status: JSON.stringify(statuses),
        limit: 100,
      });
      return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
    }

    case 'get_campaign_insights': {
      const { campaign_id, date_preset = 'last_30d', since, until } = args;
      const timeParams = (since && until)
        ? { time_range: JSON.stringify({ since, until }) }
        : { date_preset };
      const path = campaign_id ? `/${campaign_id}/insights` : `/${AD_ACCOUNT}/insights`;
      const data = await metaFetch(path, {
        fields: 'campaign_id,campaign_name,spend,impressions,clicks,ctr,cpc,cpm,reach,frequency,actions,action_values,date_start,date_stop',
        level: 'campaign',
        limit: 100,
        ...timeParams,
      });
      const enriched = enrichWithROAS(data.data || []);
      return { content: [{ type: 'text', text: JSON.stringify({ ...data, data: enriched }, null, 2) }] };
    }

    case 'get_adsets': {
      const { campaign_id, status_filter = 'ALL' } = args;
      const statuses = status_filter === 'ALL'
        ? ['ACTIVE', 'PAUSED', 'ARCHIVED', 'CAMPAIGN_PAUSED']
        : [status_filter];
      const path = campaign_id ? `/${campaign_id}/adsets` : `/${AD_ACCOUNT}/adsets`;
      const data = await metaFetch(path, {
        fields: 'id,name,status,effective_status,daily_budget,lifetime_budget,budget_remaining,campaign_id,campaign_name,optimization_goal,billing_event,bid_amount,start_time,end_time',
        effective_status: JSON.stringify(statuses),
        limit: 100,
      });
      return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
    }

    case 'get_ad_insights': {
      const { campaign_id, adset_id, date_preset = 'last_30d', since, until } = args;
      const timeParams = (since && until)
        ? { time_range: JSON.stringify({ since, until }) }
        : { date_preset };
      let path;
      if (adset_id) path = `/${adset_id}/insights`;
      else if (campaign_id) path = `/${campaign_id}/insights`;
      else path = `/${AD_ACCOUNT}/insights`;
      const data = await metaFetch(path, {
        fields: 'ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,clicks,ctr,cpc,cpm,reach,actions,action_values,date_start,date_stop',
        level: 'ad',
        limit: 100,
        ...timeParams,
      });
      const enriched = enrichWithROAS(data.data || []);
      return { content: [{ type: 'text', text: JSON.stringify({ ...data, data: enriched }, null, 2) }] };
    }

    case 'get_account_summary': {
      const { date_preset = 'last_30d', since, until } = args;
      const timeParams = (since && until)
        ? { time_range: JSON.stringify({ since, until }) }
        : { date_preset };
      const [insightsResp, accountResp] = await Promise.all([
        metaFetch(`/${AD_ACCOUNT}/insights`, {
          fields: 'spend,impressions,clicks,ctr,cpc,cpm,reach,frequency,actions,action_values',
          level: 'account',
          ...timeParams,
        }),
        metaFetch(`/${AD_ACCOUNT}`, {
          fields: 'name,account_id,currency,timezone_name,account_status,amount_spent,balance,spend_cap',
        }),
      ]);
      const [summary = { spend: '0' }] = enrichWithROAS(insightsResp.data || []);
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ account: accountResp, period_summary: summary }, null, 2),
        }],
      };
    }

    default:
      throw new Error(`Tool desconocido: ${name}`);
  }
}

// ─── MCP JSON-RPC handler ────────────────────────────────────────────────────

async function handleMcpRequest(req) {
  const { method, params, id } = req;
  try {
    switch (method) {
      case 'initialize':
        return {
          jsonrpc: '2.0', id,
          result: {
            protocolVersion: '2025-03-26',
            capabilities: { tools: {} },
            serverInfo: { name: 'meta-ads-mcp-server', version: '1.0.0' },
          },
        };

      case 'notifications/initialized':
        return null;

      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: TOOLS } };

      case 'tools/call': {
        const result = await callTool(params.name, params.arguments || {});
        return { jsonrpc: '2.0', id, result };
      }

      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };

      default:
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `Método no encontrado: ${method}` } };
    }
  } catch (err) {
    return { jsonrpc: '2.0', id, error: { code: -32000, message: err.message } };
  }
}

// ─── Vercel serverless handler ───────────────────────────────────────────────

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, DELETE');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');

  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method === 'GET') {
    return res.status(200).json({
      status: 'ok',
      server: 'meta-ads-mcp-server',
      version: '1.0.0',
      account: AD_ACCOUNT,
      tools: TOOLS.map(t => t.name),
    });
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const body = req.body;

  if (Array.isArray(body)) {
    const responses = (await Promise.all(body.map(handleMcpRequest))).filter(Boolean);
    return res.status(200).json(responses);
  }

  const response = await handleMcpRequest(body);
  if (response === null) return res.status(204).end();

  res.setHeader('Content-Type', 'application/json');
  return res.status(200).json(response);
}
