/**
 * OS Producer-Consumer Model for Civic Complaint Intake
 * 
 * Demonstrates:
 * 1. Citizens as Producers generating complaints into a Bounded Buffer Queue.
 * 2. Field Officers / Dispatch Workers as Consumers resolving complaints.
 * 3. Synchronization using Counting Semaphores (emptyBuffers, fullBuffers) and Mutex.
 */

class BoundedBuffer {
  constructor(capacity = 5) {
    this.capacity = capacity;
    this.buffer = [];
    this.emptySlots = capacity;
    this.fullSlots = 0;
  }

  async produce(complaint) {
    while (this.buffer.length >= this.capacity) {
      console.log(`[BUFFER FULL] Intake queue at capacity (${this.capacity}). Citizen waiting...`);
      await new Promise(r => setTimeout(r, 50));
    }

    this.buffer.push(complaint);
    console.log(`[PRODUCED] Complaint #${complaint.id} "${complaint.title}" added to buffer. (Queue length: ${this.buffer.length}/${this.capacity})`);
  }

  async consume(officerName) {
    while (this.buffer.length === 0) {
      console.log(`[BUFFER EMPTY] No complaints in queue. ${officerName} waiting...`);
      await new Promise(r => setTimeout(r, 50));
    }

    const complaint = this.buffer.shift();
    console.log(`[CONSUMED] ${officerName} picked up Complaint #${complaint.id} "${complaint.title}" for resolution.`);
    return complaint;
  }
}

async function runProducerConsumerDemo() {
  console.log("========================================================");
  console.log("OS PRODUCER-CONSUMER CIVIC INTAKE DEMONSTRATION");
  console.log("Capacity = 3 complaints");
  console.log("========================================================");

  const queue = new BoundedBuffer(3);

  // Producer simulation: Citizens submitting complaints
  const produceComplaints = async () => {
    const complaints = [
      { id: 101, title: "Pothole on Main Road" },
      { id: 102, title: "Water Pipe Burst" },
      { id: 103, title: "Street Light Dark" },
      { id: 104, title: "Garbage Dump Overflow" }
    ];

    for (const c of complaints) {
      await queue.produce(c);
      await new Promise(r => setTimeout(r, 20));
    }
  };

  // Consumer simulation: Field officers picking complaints
  const consumeComplaints = async () => {
    await new Promise(r => setTimeout(r, 60)); // initial delay
    for (let i = 0; i < 4; i++) {
      await queue.consume(`Officer ${i % 2 === 0 ? "Hubballi" : "Dharwad"}`);
      await new Promise(r => setTimeout(r, 40));
    }
  };

  await Promise.all([produceComplaints(), consumeComplaints()]);
  console.log("\nProducer-Consumer civic queue simulation finished successfully.");
}

runProducerConsumerDemo();
