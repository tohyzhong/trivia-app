import express from "express";
import { mailer } from "../utils/mail.js";
import {
  questionApproved,
  questionDeleted,
  questionEdited,
  questionRejected
} from "../utils/questionMailTemplates.js";
import mongoose from "mongoose";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { requireVerified, staff } from "./authMiddleware.js";
import { escapeRegex, schemas, validate } from "../utils/validate.js";

const router = express.Router();

// Mails the contributor; true when there is nobody to tell or the mail went out.
const notify = async (user, build) =>
  user ? mailer.sendMail({ to: user.email, ...build(user.username) }) : true;

const searchGuards = [staff, validate({ query: schemas.adminSearch })];

const getModelByType = (type) => {
  if (type === "classic") return ClassicQuestion;
  if (type === "knowledge") return KnowledgeQuestion;
  throw new Error("Invalid type");
};

router.get("/fetch-classic", staff, async (req, res) => {
  try {
    const result = await ClassicQuestion.aggregate([
      {
        $facet: {
          questions: [{ $match: { approved: false } }],
          categories: [{ $group: { _id: "$category" } }]
        }
      }
    ]);

    const data = result[0];
    const questions = data.questions.map((q) => ({
      ...q,
      type: "classic"
    }));
    const categories = data.categories.map((c) => c._id);
    res.status(200).json({ questions, categories });
  } catch (error) {
    console.error("Error fetching initial questions and categories:", error);
    res.status(500).send("An error occurred while fetching questions.");
  }
});

router.get("/fetch-knowledge", staff, async (req, res) => {
  try {
    const result = await KnowledgeQuestion.aggregate([
      {
        $facet: {
          questions: [{ $match: { approved: false } }]
        }
      }
    ]);

    const data = result[0];
    const questions = data.questions.map((q) => ({
      ...q,
      type: "knowledge"
    }));
    res.status(200).json({ questions });
  } catch (error) {
    console.error("Error fetching initial questions and categories:", error);
    res.status(500).send("An error occurred while fetching questions.");
  }
});

router.get("/search-classic", searchGuards, async (req, res) => {
  const { searchQuery } = req.query;

  try {
    const regex = new RegExp(escapeRegex(searchQuery), "i");

    const questions = await ClassicQuestion.find({
      $and: [
        {
          $or: [
            { question: { $regex: regex } },
            { options: { $elemMatch: { $regex: regex } } },
            { createdBy: { $regex: regex } }
          ]
        },
        {
          $or: [
            { approved: true },
            { approved: { $exists: false } },
            { approved: null }
          ]
        }
      ]
    }).limit(10);
    res.json(questions.map((q) => ({ ...q._doc, type: "classic" })));
  } catch (error) {
    console.error("Error searching questions:", error);
    res.status(500).send("An error occurred while searching for questions.");
  }
});

router.get("/search-knowledge", searchGuards, async (req, res) => {
  const { searchQuery } = req.query;

  try {
    const regex = new RegExp(escapeRegex(searchQuery), "i");

    const questions = await KnowledgeQuestion.find({
      $and: [
        {
          $or: [
            { correctOption: { $regex: regex } },
            { createdBy: { $regex: regex } }
          ]
        },
        {
          $or: [
            { approved: true },
            { approved: { $exists: false } },
            { approved: null }
          ]
        }
      ]
    }).limit(10);

    res.json(questions.map((q) => ({ ...q._doc, type: "knowledge" })));
  } catch (error) {
    console.error("Error searching questions:", error);
    res.status(500).send("An error occurred while searching for questions.");
  }
});

router.put("/approve-classic/:questionId", staff, async (req, res) => {
  const { questionId } = req.params;
  const { category, difficulty } = req.body;
  const { username } = req.user;

  try {
    if (typeof difficulty !== "number" || difficulty < 1 || difficulty > 5) {
      return res
        .status(400)
        .send("Please enter a valid difficulty between 1 and 5 (inclusive)");
    }

    const result = await ClassicQuestion.aggregate([
      { $match: { _id: new mongoose.Types.ObjectId(questionId) } },
      {
        $lookup: {
          from: "users",
          localField: "createdBy",
          foreignField: "username",
          as: "userInfo"
        }
      },
      { $unwind: { path: "$userInfo", preserveNullAndEmptyArrays: true } }
    ]);

    if (result.length === 0) {
      return res.status(404).send("Question not found");
    }

    const question = result[0];
    const user = question.userInfo || null;

    const updated = await ClassicQuestion.findByIdAndUpdate(
      questionId,
      {
        $set: {
          approved: true,
          approvedBy: username,
          category,
          difficulty
        }
      },
      { new: true }
    );

    const mailSent = await notify(user, (username) =>
      questionApproved({ type: "classic", username, q: updated })
    );

    res
      .status(200)
      .json({ message: "Question approved successfully", mailSent });
  } catch (error) {
    console.error("Error approving question:", error);
    res.status(500).send("An error occurred while approving the question.");
  }
});

router.put("/approve-knowledge/:questionId", staff, async (req, res) => {
  const { questionId } = req.params;
  const { difficulty } = req.body;
  const { username } = req.user;

  try {
    if (typeof difficulty !== "number" || difficulty < 1 || difficulty > 5) {
      return res
        .status(400)
        .send("Please enter a valid difficulty between 1 and 5 (inclusive)");
    }

    const result = await KnowledgeQuestion.aggregate([
      { $match: { _id: new mongoose.Types.ObjectId(questionId) } },
      {
        $lookup: {
          from: "users",
          localField: "createdBy",
          foreignField: "username",
          as: "userInfo"
        }
      },
      { $unwind: { path: "$userInfo", preserveNullAndEmptyArrays: true } }
    ]);

    if (result.length === 0) {
      return res.status(404).send("Question not found");
    }

    const question = result[0];
    const user = question.userInfo || null;

    const updated = await KnowledgeQuestion.findByIdAndUpdate(
      questionId,
      {
        $set: {
          approved: true,
          approvedBy: username,
          difficulty
        }
      },
      { new: true }
    );

    const mailSent = await notify(user, (username) =>
      questionApproved({ type: "knowledge", username, q: updated })
    );

    res
      .status(200)
      .json({ message: "Question approved successfully", mailSent });
  } catch (error) {
    console.error("Error approving question:", error);
    res.status(500).send("An error occurred while approving the question.");
  }
});

router.delete("/reject-classic/:questionId", staff, async (req, res) => {
  try {
    const { questionId } = req.params;
    const { reason } = req.body;

    const result = await ClassicQuestion.aggregate([
      { $match: { _id: new mongoose.Types.ObjectId(questionId) } },
      {
        $lookup: {
          from: "users",
          localField: "createdBy",
          foreignField: "username",
          as: "userInfo"
        }
      },
      { $unwind: { path: "$userInfo", preserveNullAndEmptyArrays: true } }
    ]);

    if (result.length === 0) {
      return res.status(404).json({ message: "Question not found." });
    }

    const question = result[0];
    const user = question.userInfo || null;

    await ClassicQuestion.findByIdAndDelete(questionId);
    const mailSent = await notify(user, (username) =>
      questionRejected({ type: "classic", username, q: question, reason })
    );

    res
      .status(200)
      .json({ message: "Question rejected and deleted.", mailSent });
  } catch (error) {
    console.error("Error deleting question:", error);
    res.status(500).json({ message: "Failed to reject question." });
  }
});

router.delete("/reject-knowledge/:questionId", staff, async (req, res) => {
  try {
    const { questionId } = req.params;
    const { reason } = req.body;

    const result = await KnowledgeQuestion.aggregate([
      { $match: { _id: new mongoose.Types.ObjectId(questionId) } },
      {
        $lookup: {
          from: "users",
          localField: "createdBy",
          foreignField: "username",
          as: "userInfo"
        }
      },
      { $unwind: { path: "$userInfo", preserveNullAndEmptyArrays: true } }
    ]);

    if (result.length === 0) {
      return res.status(404).json({ message: "Question not found." });
    }

    const question = result[0];
    const user = question.userInfo || null;

    await KnowledgeQuestion.findByIdAndDelete(questionId);
    const mailSent = await notify(user, (username) =>
      questionRejected({ type: "knowledge", username, q: question, reason })
    );

    res
      .status(200)
      .json({ message: "Question rejected and deleted.", mailSent });
  } catch (error) {
    console.error("Error deleting question:", error);
    res.status(500).json({ message: "Failed to reject question." });
  }
});

router.delete("/delete-:type/:questionId", staff, async (req, res) => {
  const { type, questionId } = req.params;
  const { reason } = req.body;

  try {
    let Model;
    if (type === "classic") {
      Model = ClassicQuestion;
    } else if (type === "knowledge") {
      Model = KnowledgeQuestion;
    } else {
      return res.status(400).json({ message: "Invalid question type." });
    }

    const result = await Model.aggregate([
      { $match: { _id: new mongoose.Types.ObjectId(questionId) } },
      {
        $lookup: {
          from: "users",
          localField: "createdBy",
          foreignField: "username",
          as: "userInfo"
        }
      },
      { $unwind: { path: "$userInfo", preserveNullAndEmptyArrays: true } }
    ]);

    if (result.length === 0) {
      return res.status(404).json({ message: "Question not found." });
    }

    const question = result[0];
    const user = question.userInfo || null;

    await Model.findByIdAndDelete(questionId);
    const mailSent = await notify(user, (username) =>
      questionDeleted({ type, username, q: question, reason })
    );

    res
      .status(200)
      .json({ message: "Question deleted successfully.", mailSent });
  } catch (error) {
    console.error("Error deleting question:", error);
    res
      .status(500)
      .json({ message: "An error occurred while deleting the question." });
  }
});

router.put("/update-:type/:questionId", staff, async (req, res) => {
  const { type, questionId } = req.params;
  const { question, correctOption, options, difficulty, category } = req.body;

  if (typeof difficulty !== "number" || difficulty < 1 || difficulty > 5) {
    return res
      .status(400)
      .send("Please enter a valid difficulty between 1 and 5 (inclusive)");
  }

  try {
    let Model;
    if (type === "classic") {
      if (!category || typeof category !== "string") {
        return res
          .status(400)
          .send("Category is required for classic questions.");
      }
      Model = ClassicQuestion;
    } else if (type === "knowledge") {
      Model = KnowledgeQuestion;
    } else {
      return res.status(400).send("Invalid question type.");
    }

    const result = await Model.aggregate([
      { $match: { _id: new mongoose.Types.ObjectId(questionId) } },
      {
        $lookup: {
          from: "users",
          localField: "createdBy",
          foreignField: "username",
          as: "userInfo"
        }
      },
      { $unwind: { path: "$userInfo", preserveNullAndEmptyArrays: true } }
    ]);

    if (result.length === 0) {
      return res.status(404).send("Question not found.");
    }

    const questionDoc = result[0];
    const user = questionDoc.userInfo || null;

    const updateFields = {
      question,
      correctOption,
      options,
      difficulty
    };

    if (type === "classic") updateFields.category = category;

    const updated = await Model.findByIdAndUpdate(
      questionId,
      { $set: updateFields },
      { new: true }
    );

    const mailSent = await notify(user, (username) =>
      questionEdited({ type, username, q: updated })
    );

    res
      .status(200)
      .json({ message: "Question updated successfully", mailSent });
  } catch (error) {
    console.error("Error updating question:", error);
    res.status(500).send("An error occurred while updating the question.");
  }
});

router.post("/request", requireVerified, async (req, res) => {
  const {
    question,
    options,
    correctOption,
    explanation,
    category,
    difficulty,
    approved
  } = req.body;
  // The contributor is the signed-in user; a name in the body is ignored.
  const createdBy = req.user.username;

  if (
    !question ||
    !Array.isArray(options) ||
    options.length !== 4 ||
    options.some((opt) => typeof opt !== "string" || opt.trim() === "") ||
    !Number.isInteger(correctOption) ||
    correctOption < 1 ||
    correctOption > 4 ||
    !explanation ||
    !category ||
    typeof difficulty !== "number" ||
    difficulty < 1 ||
    difficulty > 5 ||
    typeof approved !== "boolean"
  ) {
    return res.status(400).json({ message: "Invalid input data" });
  }

  try {
    const newQuestion = new ClassicQuestion({
      question: `[Contributed by ${createdBy}] ${question.trim()}`,
      options: options.map((opt) => opt.trim()),
      correctOption,
      explanation: explanation.trim(),
      category: category.trim(),
      difficulty,
      approved: false,
      createdBy
    });

    await newQuestion.save();

    res.status(201).json({ message: "Question submitted successfully." });
  } catch (err) {
    console.error("Error saving question:", err);
    res
      .status(500)
      .json({ message: "Server error while submitting question." });
  }
});

router.post("/requestknowledge", requireVerified, async (req, res) => {
  const { question, answer, difficulty } = req.body;
  const createdBy = req.user.username;

  if (
    !question ||
    typeof difficulty !== "number" ||
    difficulty < 1 ||
    difficulty > 5
  ) {
    return res.status(400).json({ message: "Invalid input data" });
  }

  try {
    const newQuestion = new KnowledgeQuestion({
      question,
      correctOption: answer,
      difficulty,
      approved: false,
      createdBy
    });

    await newQuestion.save();

    res.status(201).json({ message: "Question submitted successfully." });
  } catch (err) {
    console.error("Error saving question:", err);
    res
      .status(500)
      .json({ message: "Server error while submitting question." });
  }
});

export default router;
