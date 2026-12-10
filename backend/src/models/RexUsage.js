import mongoose from 'mongoose';

// One document per IST month: running spend, used for the monthly budget cap.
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
