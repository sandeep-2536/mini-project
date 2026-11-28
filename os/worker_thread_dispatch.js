/**
 * OS Simulation: Central CPU Dispatcher & Worker Thread Scheduling
 * 
 * Maps Operating System Multi-Core Scheduling:
 * - Central Dispatcher: Department Supervisor
 * - Worker Cores / Threads: Field Officers
 * - Ready Queue: Grievances in UNDER_REVIEW
 * - Workload Balancing: Assigning ready tasks to the core with shortest queue
 */

class WorkerCore {
  constructor(id, name) {
    this.id = id;
    this.name = name;
    this.queue = [];
    this.isBusy = false;
  }

  get queueLength() {
    return this.queue.length + (this.isBusy ? 1 : 0);
  }

  async processTask(task, onComplete) {
    this.isBusy = true;
    console.log(`[CORE ${this.id} - ${this.name}] Starting execution on Task #${task.id} "${task.title}" (Priority: ${task.priority})`);
    
    // Simulate burst execution
    await new Promise(r => setTimeout(r, task.burstTimeMs));

    console.log(`[CORE ${this.id} - ${this.name}] COMPLETED Task #${task.id}. Notifying Dispatcher.`);
    this.isBusy = false;

    if (onComplete) onComplete(task, this);

    // Pick next task in worker queue if any
    if (this.queue.length > 0) {
      const nextTask = this.queue.shift();
      this.processTask(nextTask, onComplete);
    }
  }
}

class SupervisorDispatcher {
  constructor(supervisorName, cores) {
    this.supervisorName = supervisorName;
    this.cores = cores;
    this.completedCount = 0;
  }

  dispatch(task) {
    // Affinity & Shortest Queue First (SQF) dispatch
    this.cores.sort((a, b) => a.queueLength - b.queueLength);
    const chosenCore = this.cores[0];

    console.log(`[DISPATCHER ${this.supervisorName}] Task #${task.id} (Priority: ${task.priority}) dispatched to ${chosenCore.name} (Current Load: ${chosenCore.queueLength})`);

    if (!chosenCore.isBusy) {
      chosenCore.processTask(task, (t, c) => this.onTaskDone(t, c));
    } else {
      chosenCore.queue.push(task);
      console.log(`[CORE ${chosenCore.id}] Task #${task.id} queued at index ${chosenCore.queue.length - 1}`);
    }
  }

  onTaskDone(task, core) {
    this.completedCount++;
    console.log(`[DISPATCHER NOTIFIED] Task #${task.id} resolved by ${core.name}. Ready for verification.`);
  }
}

async function runDispatcherDemo() {
  console.log("=================================================================");
  console.log("OS MULTI-CORE WORKER DISPATCHER SIMULATION");
  console.log("=================================================================");

  const core1 = new WorkerCore(1, "Field Officer Hubballi");
  const core2 = new WorkerCore(2, "Field Officer Dharwad");
  const dispatcher = new SupervisorDispatcher("North Zone Supervisor", [core1, core2]);

  const tasks = [
    { id: 201, title: "Critical Water Pipe Burst", priority: 92, burstTimeMs: 40 },
    { id: 202, title: "Fallen Tree on Transit Road", priority: 85, burstTimeMs: 35 },
    { id: 203, title: "Damaged Pavement", priority: 50, burstTimeMs: 25 },
    { id: 204, title: "Street Light Pole Dark", priority: 45, burstTimeMs: 20 }
  ];

  for (const t of tasks) {
    dispatcher.dispatch(t);
  }

  // Allow tasks to run
  await new Promise(r => setTimeout(r, 120));
  console.log("\nMulti-Core worker dispatch finished with all tasks processed.");
  console.log("=================================================================");
}

runDispatcherDemo();
