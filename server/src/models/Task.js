import mongoose from 'mongoose';

export const TASK_STATUSES = [
  'DRAFT',
  'AVAILABLE',
  'ASSIGNED',
  'IN_PROGRESS',
  'IN_REVIEW',
  'REVISION_REQUIRED',
  'COMPLETED',
  'CANCELLED',
];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

export const TASK_CATEGORIES = [
  'Commercial / Ad',
  'YouTube Long-Form',
  'Reels / TikTok / Shorts',
  'Documentary',
  'Corporate / Brand',
  'Music Video',
  'Podcast / Interview',
  'Motion Graphics',
  'Event / Wedding',
  'Other',
];

const referenceLinkSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, maxlength: 120, default: 'Reference' },
    url: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { _id: false }
);

const taskSchema = new mongoose.Schema(
  {
    task_code: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 160,
    },
    client_name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4000,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      default: 'Commercial / Ad',
    },
    instructions: {
      type: String,
      default: '',
      trim: true,
      maxlength: 8000,
    },
    reference_links: {
      type: [referenceLinkSchema],
      default: [],
    },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: 'MEDIUM',
      index: true,
    },
    payment: {
      type: Number,
      default: null,
      min: 0,
    },
    currency: {
      type: String,
      default: 'USD',
      maxlength: 8,
    },
    deadline: {
      type: Date,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: 'AVAILABLE',
      index: true,
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    revision_notes: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
    },
    created_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    assigned_editor_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    accepted_at: {
      type: Date,
      default: null,
    },
    started_at: {
      type: Date,
      default: null,
    },
    submitted_at: {
      type: Date,
      default: null,
    },
    completed_at: {
      type: Date,
      default: null,
    },
    deadline_warning_sent: {
      type: Boolean,
      default: false,
    },
    deadline_missed_sent: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
    toObject: { virtuals: true },
  }
);

taskSchema.index({ status: 1, deadline: 1 });
taskSchema.index({ assigned_editor_id: 1, status: 1 });
taskSchema.index({ created_at: -1 });

export const Task = mongoose.model('Task', taskSchema);
