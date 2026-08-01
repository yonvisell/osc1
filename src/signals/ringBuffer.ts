export class RingBuffer<T> {
  private readonly values: Array<T | undefined>
  private writeIndex = 0
  private length = 0

  constructor(readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) throw new Error('Ring buffer capacity must be positive.')
    this.values = new Array<T | undefined>(capacity)
  }

  push(value: T): void {
    this.values[this.writeIndex] = value
    this.writeIndex = (this.writeIndex + 1) % this.capacity
    this.length = Math.min(this.length + 1, this.capacity)
  }

  clear(): void {
    this.values.fill(undefined)
    this.writeIndex = 0
    this.length = 0
  }

  toArray(): T[] {
    const result: T[] = []
    const start = (this.writeIndex - this.length + this.capacity) % this.capacity
    for (let index = 0; index < this.length; index += 1) {
      const value = this.values[(start + index) % this.capacity]
      if (value !== undefined) result.push(value)
    }
    return result
  }
}
