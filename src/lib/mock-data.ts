export const demoDocument = {
  title: "Introduction to Machine Learning",
  author: "Tom M. Mitchell",
  totalPages: 24,
  chapters: [
    { id: "ch1", title: "1. What is Machine Learning?", page: 1 },
    { id: "ch2", title: "2. Supervised Learning", page: 5 },
    { id: "ch3", title: "3. Linear Regression", page: 9 },
    { id: "ch4", title: "4. Classification & Decision Trees", page: 14 },
    { id: "ch5", title: "5. Model Evaluation", page: 18 },
    { id: "ch6", title: "6. Overfitting & Regularization", page: 22 },
  ],
  pages: [
    { page: 1, heading: "What is Machine Learning?", content: [
      "Machine learning is the study of computer algorithms that improve automatically through experience. Instead of being explicitly programmed for every rule, a learning system uses data to identify patterns and make decisions.",
      "A classic definition by Tom Mitchell states: A computer program is said to learn from experience E with respect to some class of tasks T and performance measure P, if its performance at tasks in T, as measured by P, improves with experience E.",
      "This idea powers many modern applications: spam filters learn from emails, recommendation systems learn from viewing behavior, and vision models learn from labeled images.",
    ], keyIdea: "Learning = improving performance on a task using experience (data)." },
    { page: 2, heading: "Why Machine Learning Matters", content: [
      "Traditional software works well when rules are clear and stable. Machine learning becomes valuable when rules are too complex to hand-code, when data changes over time, or when the system must adapt to new examples.",
      "For students, machine learning combines ideas from statistics, linear algebra, optimization, and computer science. Understanding the intuition behind models is as important as memorizing formulas.",
      "In practice, good ML systems depend on three ingredients: relevant data, an appropriate model, and a reliable evaluation method.",
    ], keyIdea: "ML is useful when patterns are complex, dynamic, or data-driven." },
    { page: 3, heading: "Types of Machine Learning", content: [
      "Supervised learning uses labeled examples, where each input has a known output. Common tasks include classification and regression.",
      "Unsupervised learning finds structure in unlabeled data. Clustering and dimensionality reduction are typical examples.",
      "Reinforcement learning trains an agent to take actions in an environment to maximize long-term reward. It is widely used in robotics and games.",
    ], keyIdea: "The three main types are supervised, unsupervised, and reinforcement learning." },
    { page: 4, heading: "The Machine Learning Workflow", content: [
      "A typical workflow starts with defining the problem and collecting data. Then comes data cleaning, feature preparation, model selection, training, and evaluation.",
      "Evaluation should be done on unseen data to estimate real-world performance. A model that memorizes training examples may fail on new inputs.",
      "The workflow is iterative: insights from errors often lead to better data, better features, or a better choice of model.",
    ], keyIdea: "ML is an iterative process, not a one-time training step." },
    { page: 5, heading: "Supervised Learning", content: [
      "In supervised learning, the model learns a mapping from inputs X to outputs Y using labeled training data. The goal is to generalize to new, unseen inputs.",
      "If the output is a category (such as spam/not spam), the task is classification. If the output is a continuous value (such as house price), the task is regression.",
      "The quality of labels strongly affects performance. Noisy or biased labels can mislead even powerful models.",
    ], keyIdea: "Supervised learning learns from labeled input-output pairs." },
  ],
};

export const plannerSeed = {
  subjects: [
    { id: "s1", name: "Machine Learning", color: "bg-violet-500", topics: ["Intro to ML", "Regression", "Classification", "Model Evaluation"] },
    { id: "s2", name: "DBMS", color: "bg-blue-500", topics: ["SQL Basics", "Normalization", "Transactions"] },
    { id: "s3", name: "Data Structures", color: "bg-emerald-500", topics: ["Arrays & Linked Lists", "Trees", "Graphs"] },
  ],
  tasks: [
    { id: "t1", title: "Read ML Chapter 1-2", subject: "Machine Learning", date: "2026-12-25", duration: "1.5h", done: true, type: "Study" },
    { id: "t2", title: "Practice SQL queries", subject: "DBMS", date: "2026-12-25", duration: "1h", done: false, type: "Practice" },
    { id: "t3", title: "Revise Regression formulas", subject: "Machine Learning", date: "2026-12-26", duration: "1h", done: false, type: "Revision" },
    { id: "t4", title: "Trees - traversal problems", subject: "Data Structures", date: "2026-12-26", duration: "2h", done: false, type: "Practice" },
    { id: "t5", title: "Normalization notes", subject: "DBMS", date: "2026-12-27", duration: "1h", done: false, type: "Study" },
    { id: "t6", title: "Weekly mock quiz", subject: "Machine Learning", date: "2026-12-28", duration: "45m", done: false, type: "Quiz" },
  ],
};

export const notesSeed = [
  { id: "n1", title: "Machine Learning - Core Concepts", subject: "Computer Science", linkedTo: "Introduction to Machine Learning", updated: "Today, 10:30 AM",
    content: "Machine learning enables systems to learn from data.\n\nKey points:\n- Supervised learning uses labeled data\n- Unsupervised learning finds hidden patterns\n- Evaluation on unseen data matters\n\nReminder: review bias-variance tradeoff.", color: "border-violet-500/30" },
  { id: "n2", title: "SQL Quick Revision", subject: "DBMS", linkedTo: "Database Management Systems", updated: "Yesterday",
    content: "SELECT - retrieve data\nWHERE - filter rows\nJOIN - combine tables\nGROUP BY - aggregate rows\n\nPractice: write 5 queries on student/course tables.", color: "border-blue-500/30" },
  { id: "n3", title: "Trees & Traversals", subject: "Data Structures", linkedTo: "Data Structures and Algorithms", updated: "2 days ago",
    content: "Binary tree traversals:\n- Inorder (L, Root, R)\n- Preorder (Root, L, R)\n- Postorder (L, R, Root)\n\nBFS uses a queue. DFS uses a stack/recursion.", color: "border-emerald-500/30" },
];

export const flashcardSeed = [
  { id: "f1", front: "What is Machine Learning?", back: "A field of computer science where algorithms improve performance on a task through experience (data) rather than explicit rules.", deck: "Machine Learning", difficulty: "easy" as const },
  { id: "f2", front: "Define supervised learning.", back: "A type of ML that learns from labeled input-output pairs to predict outputs for new inputs.", deck: "Machine Learning", difficulty: "medium" as const },
  { id: "f3", front: "Classification vs Regression?", back: "Classification predicts discrete categories; regression predicts continuous numeric values.", deck: "Machine Learning", difficulty: "medium" as const },
  { id: "f4", front: "What is overfitting?", back: "When a model learns training data noise/details too well and performs poorly on unseen data.", deck: "Machine Learning", difficulty: "hard" as const },
  { id: "f5", front: "What does SQL stand for?", back: "Structured Query Language.", deck: "DBMS", difficulty: "easy" as const },
  { id: "f6", front: "What is normalization?", back: "Organizing database tables to reduce redundancy and improve data integrity.", deck: "DBMS", difficulty: "medium" as const },
];

export const quizSeed = {
  title: "Machine Learning Basics",
  subject: "Machine Learning",
  difficulty: "Medium",
  questions: [
    { id: "q1", question: "Which definition best describes machine learning?", options: ["Programming explicit rules for every case", "Algorithms that improve through experience/data", "A database storage technique", "A type of computer hardware"], answer: 1, explanation: "ML systems learn patterns from data and improve performance with experience." },
    { id: "q2", question: "Which task is a classification problem?", options: ["Predicting house price", "Predicting temperature tomorrow", "Detecting spam vs not spam", "Estimating a person's height"], answer: 2, explanation: "Classification predicts discrete labels/categories such as spam or not spam." },
    { id: "q3", question: "What does overfitting mean?", options: ["Model is too simple", "Model performs well on training but poorly on new data", "Model trains too fast", "Model has no parameters"], answer: 1, explanation: "Overfitting happens when the model memorizes training noise instead of learning general patterns." },
    { id: "q4", question: "Which is an example of unsupervised learning?", options: ["Linear regression with labels", "K-means clustering", "Spam classification", "Predicting exam scores from past marks"], answer: 1, explanation: "Clustering groups unlabeled data based on similarity." },
    { id: "q5", question: "Why evaluate on unseen data?", options: ["To make training faster", "To estimate real-world generalization", "To reduce dataset size", "To avoid using labels"], answer: 1, explanation: "Unseen data reveals whether the model generalizes beyond memorized examples." },
  ],
};

export const revisionSeed = [
  { id: "r1", title: "Machine Learning - Core Concepts", subject: "Machine Learning", type: "Flashcards", due: "Due today", status: "due" as const, cards: 12 },
  { id: "r2", title: "SQL Basics", subject: "DBMS", type: "Notes", due: "Due today", status: "due" as const, cards: 8 },
  { id: "r3", title: "Binary Trees", subject: "Data Structures", type: "Flashcards", due: "Overdue by 1 day", status: "overdue" as const, cards: 10 },
  { id: "r4", title: "Classification vs Regression", subject: "Machine Learning", type: "Topic", due: "Tomorrow", status: "upcoming" as const, cards: 6 },
  { id: "r5", title: "Normalization", subject: "DBMS", type: "Topic", due: "In 2 days", status: "upcoming" as const, cards: 5 },
];

export const analyticsSeed = {
  stats: [
    { label: "Total reading time", value: "24h 30m", change: "+3h this week" },
    { label: "Resources completed", value: "8", change: "2 this month" },
    { label: "Pages read", value: "342", change: "+48 this week" },
    { label: "Quiz average", value: "78%", change: "+6% improvement" },
  ],
  weekly: [
    { day: "Mon", hours: 1.5 }, { day: "Tue", hours: 2.2 }, { day: "Wed", hours: 1.0 },
    { day: "Thu", hours: 2.8 }, { day: "Fri", hours: 1.7 }, { day: "Sat", hours: 3.2 }, { day: "Sun", hours: 0.8 },
  ],
  subjects: [
    { name: "Machine Learning", progress: 72, color: "bg-violet-500" },
    { name: "DBMS", progress: 58, color: "bg-blue-500" },
    { name: "Data Structures", progress: 81, color: "bg-emerald-500" },
    { name: "AI Notes", progress: 35, color: "bg-amber-500" },
  ],
  quizzes: [
    { name: "ML Basics", score: 80 }, { name: "SQL Intro", score: 65 },
    { name: "Trees", score: 90 }, { name: "Regression", score: 72 }, { name: "DBMS", score: 84 },
  ],
  activity: [
    { text: "Completed quiz: Machine Learning Basics", time: "Today" },
    { text: "Read 12 pages of Intro to ML", time: "Today" },
    { text: "Created 6 flashcards for DBMS", time: "Yesterday" },
    { text: "Finished study session: Data Structures", time: "Yesterday" },
    { text: "Added note: SQL Quick Revision", time: "2 days ago" },
  ],
};
