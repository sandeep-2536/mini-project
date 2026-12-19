/**
 * Bridge connecting the algorithms directory with the backend server.
 */
import { classifyComplaint, DEPARTMENT_RULES } from "../../../algorithms/classification.js";
import { calculateBasePriority, calculateAgedPriority, getPriorityTier } from "../../../algorithms/priority_calculation.js";
import { ComplaintPriorityQueue } from "../../../algorithms/priority_queue.js";
import { COMPLAINT_STATES, TRANSITION_RULES, validateStateTransition } from "../../../algorithms/resolution_state_machine.js";

export {
  classifyComplaint,
  DEPARTMENT_RULES,
  calculateBasePriority,
  calculateAgedPriority,
  getPriorityTier,
  ComplaintPriorityQueue,
  COMPLAINT_STATES,
  TRANSITION_RULES,
  validateStateTransition
};
