/**
 * Deterministic Finite Automaton (DFA) State Machine for Grievance Lifecycle
 * 
 * Formal Definition:
 * M = (Q, Sigma, delta, q0, F)
 * - Q: { SUBMITTED, UNDER_REVIEW, ASSIGNED, IN_PROGRESS, RESOLVED, CLOSED, REJECTED }
 * - Sigma: { TRIAGE, ASSIGN_OFFICER, START_WORK, SUBMIT_RESOLUTION, APPROVE_RESOLUTION, REJECT_RESOLUTION, CANCEL }
 * - q0: SUBMITTED
 * - F: { CLOSED, REJECTED }
 */

export const COMPLAINT_STATES = {
  SUBMITTED: "SUBMITTED",
  UNDER_REVIEW: "UNDER_REVIEW",
  ASSIGNED: "ASSIGNED",
  IN_PROGRESS: "IN_PROGRESS",
  RESOLVED: "RESOLVED",
  CLOSED: "CLOSED",
  REJECTED: "REJECTED"
};

export const TRANSITION_RULES = {
  SUBMITTED: [
    { action: "TRIAGE", target: "UNDER_REVIEW", allowedRoles: ["SUPERVISOR", "ADMIN"] },
    { action: "ASSIGN_OFFICER", target: "ASSIGNED", allowedRoles: ["SUPERVISOR", "ADMIN"] },
    { action: "REJECT", target: "REJECTED", allowedRoles: ["SUPERVISOR", "ADMIN"] }
  ],
  UNDER_REVIEW: [
    { action: "ASSIGN_OFFICER", target: "ASSIGNED", allowedRoles: ["SUPERVISOR", "ADMIN"] },
    { action: "REJECT", target: "REJECTED", allowedRoles: ["SUPERVISOR", "ADMIN"] }
  ],
  ASSIGNED: [
    { action: "START_WORK", target: "IN_PROGRESS", allowedRoles: ["FIELD_OFFICER", "MUNICIPAL_OFFICER"] },
    { action: "REASSIGN", target: "ASSIGNED", allowedRoles: ["SUPERVISOR", "ADMIN"] }
  ],
  IN_PROGRESS: [
    { action: "SUBMIT_RESOLUTION", target: "RESOLVED", allowedRoles: ["FIELD_OFFICER", "MUNICIPAL_OFFICER"] },
    { action: "REASSIGN", target: "ASSIGNED", allowedRoles: ["SUPERVISOR", "ADMIN"] }
  ],
  RESOLVED: [
    { action: "APPROVE_RESOLUTION", target: "CLOSED", allowedRoles: ["SUPERVISOR", "ADMIN"] },
    { action: "REJECT_RESOLUTION", target: "IN_PROGRESS", allowedRoles: ["SUPERVISOR", "ADMIN"] } // Rollback for rework
  ],
  CLOSED: [],
  REJECTED: []
};

/**
 * Validates whether a state transition is legal according to the DFA and RBAC rules.
 * @param {string} currentState
 * @param {string} action
 * @param {string} actorRole
 * @returns {{ valid: boolean, nextState?: string, error?: string }}
 */
export function validateStateTransition(currentState, action, actorRole) {
  const transitions = TRANSITION_RULES[currentState];
  if (!transitions) {
    return { valid: false, error: `Unknown state: ${currentState}` };
  }

  const matching = transitions.find(t => t.action === action);
  if (!matching) {
    return {
      valid: false,
      error: `Illegal transition: Cannot execute '${action}' from state '${currentState}'.`
    };
  }

  if (!matching.allowedRoles.includes(actorRole)) {
    return {
      valid: false,
      error: `Access Denied: Role '${actorRole}' is not authorized to trigger '${action}'.`
    };
  }

  return {
    valid: true,
    nextState: matching.target
  };
}
