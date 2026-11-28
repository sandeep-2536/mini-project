/**
 * Priority Queue (Max-Heap) for Civic Complaint Scheduling
 * 
 * Provides O(log n) insertion and extraction of highest-priority complaints,
 * mimicking OS priority-preemptive and aging queue structures.
 */

export class ComplaintPriorityQueue {
  constructor() {
    this.heap = [];
  }

  /**
   * Returns total items in queue.
   */
  size() {
    return this.heap.length;
  } 

  /**
   * Checks if queue is empty.
   */
  isEmpty() {
    return this.heap.length === 0;
  }

  /**
   * Inserts a complaint into max-heap. O(log n)
   * @param {Object} complaint - Must have priority_score or effective_score
   */
  enqueue(complaint) {
    this.heap.push(complaint);
    this._bubbleUp(this.heap.length - 1);
  }

  /**
   * Retrieves and removes highest priority complaint. O(log n)
   * @returns {Object|null}
   */
  dequeue() {
    if (this.isEmpty()) return null;
    const top = this.heap[0];
    const bottom = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = bottom;
      this._sinkDown(0);
    }
    return top;
  }

  /**
   * Peeks top item without removing. O(1)
   */
  peek() {
    return this.heap[0] || null;
  }

  /**
   * Helper to get effective priority score of an element.
   */
  _getScore(element) {
    if (!element) return -Infinity;
    return Number(element.effective_score ?? element.priority_score ?? 0);
  }

  _bubbleUp(index) {
    let current = index;
    const element = this.heap[current];
    const score = this._getScore(element);

    while (current > 0) {
      const parentIndex = Math.floor((current - 1) / 2);
      const parent = this.heap[parentIndex];
      if (score <= this._getScore(parent)) break;
      this.heap[current] = parent;
      current = parentIndex;
    }
    this.heap[current] = element;
  }

  _sinkDown(index) {
    const length = this.heap.length;
    const element = this.heap[index];
    const score = this._getScore(element);
    let current = index;

    while (true) {
      let leftIndex = 2 * current + 1;
      let rightIndex = 2 * current + 2;
      let largest = current;

      if (leftIndex < length && this._getScore(this.heap[leftIndex]) > this._getScore(this.heap[largest])) {
        largest = leftIndex;
      }
      if (rightIndex < length && this._getScore(this.heap[rightIndex]) > this._getScore(this.heap[largest])) {
        largest = rightIndex;
      }
      if (largest === current) break;

      this.heap[current] = this.heap[largest];
      current = largest;
    }
    this.heap[current] = element;
  }

  /**
   * Returns sorted list of all complaints by priority descending. O(n log n)
   */
  toSortedArray() {
    const copy = new ComplaintPriorityQueue();
    copy.heap = [...this.heap];
    const sorted = [];
    while (!copy.isEmpty()) {
      sorted.push(copy.dequeue());
    }
    return sorted;
  }
}
