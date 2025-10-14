const firebaseConfig = {
    apiKey: "AIzaSyA0nIT9TW_NsIpmdDzT3aMQU1qpi5UqWNw",
    authDomain: "request-fss-buu-c96fd.firebaseapp.com",
    projectId: "request-fss-buu-c96fd",
    storageBucket: "request-fss-buu-c96fd.firebasestorage.app",
    messagingSenderId: "124792563513",
    appId: "1:124792563513:web:d844be3f4851435f4d6ae8",
    measurementId: "G-8J51R454JM"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Initialize Firestore
const db = firebase.firestore();

// Initialize Auth
const auth = firebase.auth();