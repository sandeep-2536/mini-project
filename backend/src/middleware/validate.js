export function handleValidation(req, res, next) {
  // express-validator results are attached by route-level validation chains.
  import("express-validator").then(({ validationResult }) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        message: "Please correct the submitted details.",
        errors: errors.array().map(({ path, msg }) => ({ field: path, message: msg }))
      });
    }
    next();
  }).catch(next);
}
