import { Request, Response, Router } from "express";

const router = Router();

router.get("/", (_: Request, res: Response) => res.json({ msg: "Auth Microservice Running! 🌉" }));

router.all("/{*path}", (_: Request, res: Response) => res.status(404).json({ msg: "Auth Microservice: Route Does Not Exist! 🛑🤚" }));

export default router;