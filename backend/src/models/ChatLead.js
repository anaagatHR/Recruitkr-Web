import mongoose from 'mongoose';

const str = { type: String, trim: true };

const chatLeadSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, unique: true },
    kind: { type: String, enum: ['candidate', 'employer', 'unknown'], default: 'unknown' },
    fields: {
      name: str,
      mobile: str,
      city: str,
      jobType: str,
      experience: str,
      qualification: str,
      currentSalary: str,
      expectedSalary: str,
      noticePeriod: str,
      preferredLocation: str,
      notes: str,
    },
    employer: { name: str, company: str, email: str, mobile: str, requirement: str },
    contactMessageId: { type: mongoose.Schema.Types.ObjectId, default: null },
    resume: {
      driveFileId: String,
      fileName: String,
      mimeType: String,
      uploadedAt: Date,
    },
    consentShownAt: { type: Date, default: null },
    messages: [
      {
        _id: false,
        role: { type: String, enum: ['user', 'assistant'], required: true },
        text: { type: String, default: '' },
        at: { type: Date, default: Date.now },
      },
    ],
    usage: {
      inputTokens: { type: Number, default: 0 },
      outputTokens: { type: Number, default: 0 },
      costUsd: { type: Number, default: 0 },
    },
    ipHash: String,
    userAgent: String,
    pageUrl: String,
    utm: mongoose.Schema.Types.Mixed,
    status: { type: String, enum: ['active', 'completed'], default: 'active' },
    purgeAfter: { type: Date, required: true },
  },
  // A Claude turn holds the lead for up to 25 s; a stale save must fail, not overwrite newer fields.
  { timestamps: true, collection: 'chatleads', optimisticConcurrency: true },
);

chatLeadSchema.index({ 'fields.mobile': 1 });
chatLeadSchema.index({ createdAt: -1 });
chatLeadSchema.index({ purgeAfter: 1 }, { expireAfterSeconds: 0 });

export const ChatLead = mongoose.model('ChatLead', chatLeadSchema);
