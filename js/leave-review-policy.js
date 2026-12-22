// Shared UI guard; the database enforces the same rule in both workflow RPCs.
export function isOwnLeaveRequest(item, actorId) {
  const actor = String(actorId || "");
  return Boolean(actor) && (item?.employeeId === actor || item?.createdBy === actor);
}
