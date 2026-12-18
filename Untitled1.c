
#include <stdio.h>

#define SIZE 5

int mutex = 1;
int empty = SIZE;
int full = 0;

int buffer[SIZE];
int count = 0;

void producer()
{
    int item;

    if (empty == 0)
    {
        printf("Buffer is FULL!\n");
        return;
    }

    if (mutex == 0)
    {
        printf("Buffer is busy!\n");
        return;
    }

    printf("Enter item to produce: ");
    scanf("%d", &item);

    mutex--;       // wait(mutex)
    empty--;       // wait(empty)

    buffer[count] = item;
    count++;

    full++;        // signal(full)
    mutex++;       // signal(mutex)

    printf("Item produced successfully!\n");
}

void consumer()
{
    int item;

    if (full == 0)
    {
        printf("Buffer is EMPTY!\n");
        return;
    }

    if (mutex == 0)
    {
        printf("Buffer is busy!\n");
        return;
    }

    mutex--;       // wait(mutex)
    full--;        // wait(full)

    count--;
    item = buffer[count];

    empty++;       // signal(empty)
    mutex++;       // signal(mutex)

    printf("Item consumed: %d\n", item);
}

void display()
{
    printf("\n--- SEMAPHORE VALUES ---\n");
    printf("Mutex = %d\n", mutex);
    printf("Empty = %d\n", empty);
    printf("Full  = %d\n", full);
    printf("Items in buffer = %d\n", count);
}

int main()
{
    int choice;

    do
    {
        printf("\n=== PRODUCER CONSUMER ===\n");
        printf("1. Produce item\n");
        printf("2. Consume item\n");
        printf("3. Display status\n");
        printf("4. Exit\n");
        printf("Enter choice: ");
        scanf("%d", &choice);

        switch (choice)
        {
            case 1:
                producer();
                break;

            case 2:
                consumer();
                break;

            case 3:
                display();
                break;

            case 4:
                printf("Program ended.\n");
                break;

            default:
                printf("Invalid choice!\n");
        }

    } while (choice != 4);

    return 0;
}
