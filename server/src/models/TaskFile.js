import mongoose from 'mongoose';

export const FILE_CATEGORIES = [
  'RAW_FOOTAGE',
  'EDITED_VIDEO',
  'PREVIEW_VERSION',
  'FINAL_OUTPUT',
  'IMAGE',
  'PDF',
  'AUDIO',
  'ARCHIVE',
];

const taskFileSchema = new mongoose.Schema(
  {
    task_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Task',
      required: true,
      index: true,
    },
    uploaded_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    file_name: {
      type: String,
      required: true,
      trim: true,
    },
    stored_name: {
      type: String,
      required: true,
    },
    file_url: {
      type: String,
      required: true,
    },
    file_type: {
      type: String,
      required: true,
    },
    file_size: {
      type: Number,
      required: true,
    },
    file_category: {
      type: String,
      enum: FILE_CATEGORIES,
      required: true,
      default: 'RAW_FOOTAGE',
    },
    notes: {
      type: String,
      default: '',
      maxlength: 500,
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: false },
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret.stored_name;
        delete ret.__v;
        return ret;
      },
    },
  }
);

taskFileSchema.index({ task_id: 1, created_at: -1 });

export const TaskFile = mongoose.model('TaskFile', taskFileSchema);
