import { Schema, model, InferSchemaType } from "mongoose";

const CasesSchema = new Schema({
  name: { type: String },
  description: { type: String },
  icon: { type: String },
  rarity: { type: String },
  quantity: { type: String, default: "0" },
  price: { type: String },
  priority: { type: String, default: "1" },
  content: [
    {
      _id: Schema.Types.ObjectId,
      chance: Number,
    },
  ],
  createdAt: { type: Date, default: Date.now },
});

export type ICase = InferSchemaType<typeof CasesSchema>;

const CasesModel = model<ICase>("case", CasesSchema);

export default CasesModel;
