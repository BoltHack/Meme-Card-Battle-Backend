import { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import mongoose from "mongoose";

import { PageRender_v2 } from "../../middlewares/PageRender";

import BlogsModel from "../../models/BlogsModel";
import UsersModel from "../../models/UsersModel";
import CardsModel from "../../models/CardsModel";
import HelpsModel from "../../models/HelpsModel";
import DocumentsModel from "../../models/DocumentsModel";

import App_GlobalConfigModel from "../../models/admin/App_GlobalConfigModel";
import CasesModel from "../../models/CasesModel";
import { resourceLimits } from "worker_threads";

interface UserData {
  id: string;
  name: string;
}
interface BasicData {
  locale: string;
}
interface CustomRequest extends Request {
  user?: UserData;
  basicData: BasicData;
}
class AdminController_View {
  static BlogListView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { article_type, visibility } = req.params;
      const pageQuery = parseInt(req.query.page as string, 10);
      const page = isNaN(pageQuery) || pageQuery < 1 ? 1 : pageQuery;

      const limit = 7;
      const skip = (page - 1) * limit;

      const filter = {
        category: article_type === "blog" ? { $ne: "news" } : "news",
        isVisibility: visibility,
      };

      const [allBlogs, totalBlogs] = await Promise.all([
        BlogsModel.find(filter).sort({ date: -1 }).skip(skip).limit(limit),
        BlogsModel.countDocuments(filter),
      ]);

      const blogsData = allBlogs.map((blog) => ({
        author: blog.author?.name,
        title: blog.main_content?.title,
        description: blog.main_content?.description,
        cover: blog.main_content?.cover,
        category: blog.category,
        date: blog.date,
        isVisibility: blog.isVisibility,
        id: blog._id,
      }));

      const renderData = {
        blog: blogsData,
        currentPage: page,
        totalPages: Math.max(1, Math.ceil(totalBlogs / limit)),
      };
      return PageRender_v2("no_auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static EditBlogView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { blog_id } = req.params;

      if (!mongoose.Types.ObjectId.isValid(blog_id)) {
        return res.status(404).json({ error: "Страница не найдена." });
      }

      const blogRead = await BlogsModel.findById(blog_id);

      if (!blogRead) {
        return res.status(404).json({ error: "Страница не найдена." });
      }

      const blogData = {
        title: blogRead.main_content?.title,
        description: blogRead.main_content?.description,
        cover: blogRead.main_content?.cover,
        category: blogRead.category,
        date: blogRead.date,
        content: blogRead.content,
      };
      return PageRender_v2("auth", blogData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static TeamView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const pageQuery = parseInt(req.query.page as string, 10);
      const page = isNaN(pageQuery) || pageQuery < 1 ? 1 : pageQuery;

      const limit = 9;
      const skip = (page - 1) * limit;

      const filter = { role: { $in: ["Admin"] } };

      const [staff, totalstaff] = await Promise.all([
        UsersModel.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        UsersModel.countDocuments(filter),
      ]);

      const staffList = staff.map((stf) => ({
        id: stf._id.toString(),
        name: stf.name,
        image: stf.image,
        role: stf.role,
      }));

      const renderData = {
        staffList,
        currentPage: page,
        totalPages: Math.max(1, Math.ceil(totalstaff / limit)),
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static UserList = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const pageQuery = parseInt(req.query.page as string, 10);
      const page = isNaN(pageQuery) || pageQuery < 1 ? 1 : pageQuery;

      const limit = 9;
      const skip = (page - 1) * limit;

      const filter = { role: { $nin: ["Admin"] } };

      const [users, totalUsers] = await Promise.all([
        UsersModel.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        UsersModel.countDocuments(filter),
      ]);

      const userList = users.map((user) => ({
        id: user._id.toString(),
        name: user.name,
        image: user.image,
        role: user.role,
      }));

      const renderData = {
        userList,
        currentPage: page,
        totalPages: Math.max(1, Math.ceil(totalUsers / limit)),
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static CardListView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { cards_category } = req.params;

      const cardQuery = {};

      if (cards_category !== "all") {
        cardQuery["card_lvl_info.lvl_name"] =
          String(cards_category).toUpperCase();
      }

      const allCards = await CardsModel.find(cardQuery);

      const cardsData = allCards.map((card) => ({
        card_id: card._id.toString(),
        card_name: card.card_name,
        card_avatar: card.card_avatar,
        card_description: card.card_description,
        card_damage: card.card_stats.card_damage,
        card_protection: card.card_stats.card_protection,
        lvl_number: card.card_lvl_info.lvl_number,
        lvl_name: card.card_lvl_info.lvl_name,
        power_slot: card.power_slot,
      }));

      const renderData = {
        card: cardsData,
      };
      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static EditCardView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { card_id } = req.params;

      if (!mongoose.Types.ObjectId.isValid(card_id)) {
        return res.status(404).json({ error: "Страница не найдена." });
      }

      const card_info = await CardsModel.findById(card_id);

      if (!card_info) {
        return res.status(404).json({ error: "Страница не найдена." });
      }

      const renderData = {
        card_name: card_info.card_name,
        card_avatar: card_info.card_avatar,
        card_description: card_info.card_description,
        card_damage: card_info.card_stats.card_damage,
        card_protection: card_info.card_stats.card_protection,
        lvl_number: card_info.card_lvl_info.lvl_number,
        lvl_name: card_info.card_lvl_info.lvl_name,
        power_slot: card_info.power_slot,
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static SettingsView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const config = await App_GlobalConfigModel.getSettings();

      const renderData = config;

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      const errorMessage =
        err instanceof Error ? err.message : "Неизвестная ошибка";
      return res.status(500).json({ error: errorMessage });
    }
  };

  static CaseListView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const pageQuery = parseInt(req.query.page as string, 10);
      const page = isNaN(pageQuery) || pageQuery < 1 ? 1 : pageQuery;

      const limit = 10;
      const skip = (page - 1) * limit;

      const [cases, totalCases] = await Promise.all([
        CasesModel.find({}).sort({ date: -1 }).skip(skip).limit(limit).lean(),
        CasesModel.countDocuments({}),
      ]);

      const renderData = {
        cases,
        currentPage: page,
        totalPages: Math.max(1, Math.ceil(totalCases / limit)),
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      const errorMessage =
        err instanceof Error ? err.message : "Неизвестная ошибка";
      return res.status(500).json({ error: errorMessage });
    }
  };

  static EditCaseDataView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { case_id } = req.params;

      if (!mongoose.Types.ObjectId.isValid(case_id)) {
        return res.status(404).json({ error: "Кейс не найден." });
      }

      const case_info = await CasesModel.findById(case_id);

      if (!case_info) {
        return res.status(404).json({ error: "Кейс не найден." });
      }

      const renderData = {
        name: case_info.name,
        description: case_info.description,
        icon: case_info.icon,
        rarity: case_info.rarity,
        quantity: case_info.quantity,
        price: case_info.price,
        priority: case_info.priority,
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static EditCaseContentView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { case_id } = req.params;

      if (!mongoose.Types.ObjectId.isValid(case_id)) {
        return res.status(404).json({ error: "Кейс не найден." });
      }

      const case_info = await CasesModel.findById(case_id);

      if (!case_info) {
        return res.status(404).json({ error: "Кейс не найден." });
      }

      const cardIds = case_info.content.map((c) => c._id.toString());

      const case_cards = await CardsModel.find({ _id: { $in: cardIds } });

      const formattedCardsArray = case_cards.flatMap((card) => {
        const isRandom = case_info.content.find(
          (c) => c._id.toString() === card._id.toString(),
        );
        const chance = isRandom.chance;

        return {
          id: card.id,
          name: card.card_name,
          description: card.card_description || "",
          avatar: card.card_avatar,
          lvl: card.card_lvl_info?.lvl_number || 1,
          rarity: card.card_lvl_info?.lvl_name || "Default",
          damage: card.card_stats?.card_damage || 0,
          protection: card.card_stats?.card_protection || 0,
          power_slot: card.power_slot || 5,
          chance: chance,
        };
      });

      const renderData = {
        case_name: case_info.name,
        cards: formattedCardsArray,
      };
      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static LinksListView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { links_type } = req.params;
      const pageQuery = parseInt(req.query.page as string, 10);
      const page = isNaN(pageQuery) || pageQuery < 1 ? 1 : pageQuery;

      const limit = 4;
      const skip = (page - 1) * limit;

      const config = await App_GlobalConfigModel.getSettings();

      const allLinks = config?.links || [];

      const main_mode = links_type === "main" ? true : false;

      const filteredLinks = allLinks.filter(
        (links: any) => links.main_priority === main_mode,
      );

      const totalLinks = filteredLinks.length;

      const linkList = filteredLinks
        .slice(skip, skip + limit)
        .map((links: any) => ({
          id: links._id.toString(),
          name: links.name,
          link: links.link,
          icon: links.icon,
          priority: String(links.priority),
          main_priority: Boolean(links.main_priority),
        }));

      const renderData = {
        linkList,
        currentPage: page,
        totalPages: Math.max(1, Math.ceil(totalLinks / limit)),
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static EditLinkView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { link_id } = req.params;

      const errorMsg = "Страница не найдена.";

      if (!mongoose.Types.ObjectId.isValid(link_id)) {
        return res.status(404).json({ error: errorMsg });
      }

      const link_info = await App_GlobalConfigModel.getSettings();

      const linkIndex = link_info.links.findIndex(
        (c) => c._id.toString() === link_id.toString(),
      );

      const link_data = link_info.links[linkIndex];

      const renderData = {
        name: link_data.name,
        link: link_data.link,
        icon: link_data.icon,
        priority: link_data.priority,
        main_priority: link_data.main_priority,
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static HelpListView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const pageQuery = parseInt(req.query.page as string, 10);
      const page = isNaN(pageQuery) || pageQuery < 1 ? 1 : pageQuery;

      const limit = 4;
      const skip = (page - 1) * limit;

      const [config, totalConfig] = await Promise.all([
        HelpsModel.find({}).sort({ date: -1 }).skip(skip).limit(limit).lean(),
        HelpsModel.countDocuments({}),
      ]);

      const helpList = config.map((item: any) => {
        return {
          id: item._id.toString(),
          title: item.title,
          summary: item.summary,
          isVisibility: item.isVisibility,
        };
      });

      const renderData = {
        helpList,
        currentPage: page,
        totalPages: Math.max(1, Math.ceil(totalConfig / limit)),
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static EditHelpView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { help_id } = req.params;

      const config = await HelpsModel.findById(help_id);

      if (!config) {
        return res.status(404).json({ error: "Данные не найдены." });
      }

      const renderData = {
        id: config._id.toString(),
        title: config.title || "",
        summary: config.summary || "",
        color: config?.icon.color || "",
        filter: config?.icon.filter || "",
        link_title: config?.link.title || "",
        link_href: config?.link.href || "",
        link_path: config?.link.path || "",
        content: config.content || "",
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static DocumentsListView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const pageQuery = parseInt(req.query.page as string, 10);
      const page = isNaN(pageQuery) || pageQuery < 1 ? 1 : pageQuery;

      const limit = 4;
      const skip = (page - 1) * limit;

      const [documents, totalDocuments] = await Promise.all([
        DocumentsModel.find({})
          .sort({ date: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        DocumentsModel.countDocuments({}),
      ]);

      const documentList = documents.map((item: any) => {
        return {
          id: item._id.toString(),
          path_name: item.path_name,
          title: item.title,
          summary: item.summary,
          isVisibility: item.isVisibility,
        };
      });

      const renderData = {
        documentList,
        currentPage: page,
        totalPages: Math.max(1, Math.ceil(totalDocuments / limit)),
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static EditDocumentsView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { document_id } = req.params;

      const config = await DocumentsModel.findById(document_id);

      if (!config) {
        return res.status(404).json({ error: "Данные не найдены." });
      }

      const renderData = {
        id: config._id.toString(),
        path_name: config.path_name || "",
        title: config.title || "",
        summary: config.summary || "",
        content: config.content || "",
      };

      return PageRender_v2("auth", renderData)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };

  static LogsView = async (
    req: CustomRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { logs_type } = req.params;

      let logs_category = "";

      if (logs_type === "info") {
        logs_category = "combined";
      } else if (logs_type === "error") {
        logs_category = "errors";
      } else if (logs_type === "warn") {
        logs_category = "warn";
      } else {
        return res.status(404).json({ error: "Данный лог пустой." });
      }

      const date = new Date();

      const getDay = String(date.getDate()).padStart(2, "0");
      const getMonth = String(date.getMonth() + 1).padStart(2, "0");
      const getYear = date.getFullYear();

      const filePath = path.join(
        process.cwd(),
        "logs",
        `${logs_category}-${getYear}-${getMonth}-${getDay}.log`,
      );

      if (
        !fs.existsSync(filePath) ||
        (fs.existsSync(filePath) && fs.readFileSync(filePath).length < 1)
      ) {
        return res
          .status(404)
          .json({ error: "В этой категории логи отсутствуют." });
      }

      const content = await fs.promises.readFile(filePath, "utf8");

      return PageRender_v2("auth", content)(req, res, next);
    } catch (err) {
      console.error("Ошибка:", err);
      return res.status(500).json({ error: "Внутренняя ошибка сервера" });
    }
  };
}

export default AdminController_View;
