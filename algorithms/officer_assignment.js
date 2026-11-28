/**
 * Greedy Load Balancing and Officer Assignment Algorithm
 * 
 * Problem: Given M prioritized complaints and K available field officers,
 * assign complaints such that high-priority grievances are dispatched first
 * while minimizing the maximum workload (makespan) across all officers.
 * 
 * Time Complexity: O(M log M + M log K)
 * - M log M for priority queue sorting
 * - M log K for Min-Heap officer extract/update
 */

export class OfficerMinHeap {
  constructor() {
    this.heap = [];
  }

  size() {
    return this.heap.length;
  }

  enqueue(officer) {
    this.heap.push(officer);
    this._bubbleUp(this.heap.length - 1);
  }

  dequeueMin() {
    if (this.heap.length === 0) return null;
    const top = this.heap[0];
    const bottom = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = bottom;
      this._sinkDown(0);
    }
    return top;
  }

  _bubbleUp(index) {
    let current = index;
    const item = this.heap[current];
    while (current > 0) {
      const parentIdx = Math.floor((current - 1) / 2);
      const parent = this.heap[parentIdx];
      if (item.activeWorkload >= parent.activeWorkload) break;
      this.heap[current] = parent;
      current = parentIdx;
    }
    this.heap[current] = item;
  }

  _sinkDown(index) {
    const len = this.heap.length;
    const item = this.heap[index];
    let current = index;

    while (true) {
      let left = 2 * current + 1;
      let right = 2 * current + 2;
      let smallest = current;

      if (left < len && this.heap[left].activeWorkload < this.heap[smallest].activeWorkload) {
        smallest = left;
      }
      if (right < len && this.heap[right].activeWorkload < this.heap[smallest].activeWorkload) {
        smallest = right;
      }
      if (smallest === current) break;

      this.heap[current] = this.heap[smallest];
      current = smallest;
    }
    this.heap[current] = item;
  }
}

/**
 * Assigns complaints to available officers using Greedy Load Balancing.
 * @param {Array<Object>} complaints - List of complaints with priority_score
 * @param {Array<Object>} officers - List of field officers with current activeWorkload
 * @returns {Array<Object>} Array of assignment mappings { complaint_id, officer_id, officer_name }
 */
export function balanceAndAssignComplaints(complaints, officers) {
  if (!complaints?.length || !officers?.length) return [];

  // Sort complaints by effective priority descending
  const sortedComplaints = [...complaints].sort(
    (a, b) => Number(b.priority_score || 0) - Number(a.priority_score || 0)
  );

  // Initialize Min-Heap with deep cloned officers
  const officerHeap = new OfficerMinHeap();
  for (const o of officers) {
    officerHeap.enqueue({
      user_id: o.user_id,
      name: o.name,
      email: o.email,
      department_id: o.department_id,
      activeWorkload: Number(o.activeWorkload || o.officer_count || 0)
    });
  }

  const assignments = [];

  for (const complaint of sortedComplaints) {
    // Extract officer with minimum active tasks
    const leastLoaded = officerHeap.dequeueMin();

    assignments.push({
      complaint_id: complaint.complaint_id,
      complaint_title: complaint.title,
      priority_score: complaint.priority_score,
      assigned_officer_id: leastLoaded.user_id,
      officer_name: leastLoaded.name,
      previous_load: leastLoaded.activeWorkload,
      new_load: leastLoaded.activeWorkload + 1
    });

    // Increment workload and re-insert into min-heap
    leastLoaded.activeWorkload += 1;
    officerHeap.enqueue(leastLoaded);
  }

  return assignments;
}
