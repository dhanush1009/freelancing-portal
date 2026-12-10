import mongoose from 'mongoose';

const taskActivitySchema = new mongoose.Schema(
  {
    task_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Task',
      required: true,
      index: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    action: {
      type: String,
      required: true,
    },
    details: {
      type: String,
      default: '',
      maxlength: 2000,
    },
    previous_status: {
      type: String,
      default: null,
    },
    new_status: {
      type: String,
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret.__v;
        return ret;
      },
    },
  }
);

taskActivitySchema.index({ task_id: 1, timestamp: -1 });

export const TaskActivity = mongoose.model('TaskActivity', taskActivitySchema);
