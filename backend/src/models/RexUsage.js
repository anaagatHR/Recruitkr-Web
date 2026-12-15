import mongoose from 'mongoose';

// Running spend per IST period, for the budget caps. `month` holds the period key:
// 'YYYY-MM' for the month, 'YYYY-MM-DD' for the day.
const rexUsageSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, unique: true },
    costUsd: { type: Number, default: 0 },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
  },
  { collection: 'rex_usage' },
);

export const RexUsage = mongoose.model('RexUsage', rexUsageSchema);
