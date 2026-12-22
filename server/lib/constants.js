export const STAGES = [
  'Booking confirmed',
  'Delivery partner assigned',
  'Partner arriving at pickup',
  'Tiffin collected',
  'Out for delivery',
  'Delivered successfully',
  'Cancelled',
];

export const STAGE_KEYS = [
  'CONFIRMED',
  'ASSIGNED',
  'ARRIVING_PICKUP',
  'COLLECTED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
];

// Strict Finite State Machine (FSM) allowed transitions
export const ALLOWED_TRANSITIONS = {
  0: [1, 6],
  1: [2, 6],
  2: [3, 6],
  3: [4],
  4: [5],
  5: [],
  6: [],
};

// Role-Based Access Control (RBAC) for FSM transitions
export const TRANSITION_ROLES = {
  '0->1': ['partner', 'system'],
  '1->2': ['partner'],
  '2->3': ['partner'],
  '3->4': ['partner'],
  '4->5': ['partner'],
  '0->6': ['sender'],
  '1->6': ['sender'],
  '2->6': ['sender'],
};

export const SLOTS = [
  '11:00 AM – 11:30 AM',
  '11:30 AM – 12:00 PM',
  '12:00 PM – 12:30 PM',
  '12:30 PM – 1:00 PM',
  '1:00 PM – 1:30 PM',
];

export const RETURN_SLOTS = [
  '3:30 PM – 4:15 PM',
  '4:15 PM – 5:00 PM',
  '5:00 PM – 5:45 PM',
];

export const SUBSCRIPTION_PLANS = {
  'Weekly Tiffin': {
    name: 'Weekly Tiffin',
    days: 6,
    price: 599,
    discountNote: 'Save up to 12%',
  },
  'Monthly Tiffin': {
    name: 'Monthly Tiffin',
    days: 24,
    price: 2199,
    discountNote: 'Save up to 20%',
  },
};

export const CITIES = [
  {
    id: 'bengaluru',
    city: 'Bengaluru',
    state: 'Karnataka',
    lat: 12.9716,
    lng: 77.5946,
  },
  {
    id: 'mumbai',
    city: 'Mumbai',
    state: 'Maharashtra',
    lat: 19.076,
    lng: 72.8777,
  },
  {
    id: 'delhi',
    city: 'New Delhi',
    state: 'Delhi NCR',
    lat: 28.6139,
    lng: 77.209,
  },
  {
    id: 'hyderabad',
    city: 'Hyderabad',
    state: 'Telangana',
    lat: 17.385,
    lng: 78.4867,
  },
  {
    id: 'pune',
    city: 'Pune',
    state: 'Maharashtra',
    lat: 18.5204,
    lng: 73.8567,
  },
  {
    id: 'chennai',
    city: 'Chennai',
    state: 'Tamil Nadu',
    lat: 13.0827,
    lng: 80.2707,
  },
];

export const BENGALURU_CENTER = { lat: 12.9716, lng: 77.5946 };

export const BENGALURU_HUBS = [
  {
    name: 'Indiranagar 12th Main',
    label: 'Indiranagar 12th Main, Bengaluru',
    area: 'Indiranagar',
    lat: 12.9719,
    lng: 77.6412,
    kind: 'home',
  },
  {
    name: 'Koramangala 4th Block',
    label: 'Koramangala 4th Block, Bengaluru',
    area: 'Koramangala',
    lat: 12.9352,
    lng: 77.6245,
    kind: 'home',
  },
  {
    name: 'Jayanagar 4th Block',
    label: 'Jayanagar 4th Block, Bengaluru',
    area: 'Jayanagar',
    lat: 12.9255,
    lng: 77.5838,
    kind: 'home',
  },
  {
    name: 'HSR Layout Sector 2',
    label: 'HSR Layout Sector 2, Bengaluru',
    area: 'HSR Layout',
    lat: 12.9121,
    lng: 77.6446,
    kind: 'home',
  },
  {
    name: 'Malleshwaram 8th Cross',
    label: 'Malleshwaram 8th Cross, Bengaluru',
    area: 'Malleshwaram',
    lat: 13.0031,
    lng: 77.5643,
    kind: 'home',
  },
  {
    name: 'JP Nagar 2nd Phase',
    label: 'JP Nagar 2nd Phase, Bengaluru',
    area: 'JP Nagar',
    lat: 12.9077,
    lng: 77.5851,
    kind: 'home',
  },
  {
    name: 'Whitefield ITPL Main Rd',
    label: 'Whitefield ITPL Main Rd, Bengaluru',
    area: 'Whitefield',
    lat: 12.9855,
    lng: 77.7361,
    kind: 'home',
  },
  {
    name: 'Hebbal Ring Road',
    label: 'Hebbal Ring Road, Bengaluru',
    area: 'Hebbal',
    lat: 13.0358,
    lng: 77.597,
    kind: 'home',
  },
  {
    name: 'Christ University Central Campus',
    label: 'Christ University, Hosur Road, Bengaluru',
    area: 'SG Palya',
    lat: 12.9345,
    lng: 77.6061,
    kind: 'campus',
  },
  {
    name: 'RV College of Engineering',
    label: 'RV College of Engineering, Mysore Rd, Bengaluru',
    area: 'Pattanagere',
    lat: 12.9237,
    lng: 77.4987,
    kind: 'campus',
  },
  {
    name: 'BMS College of Engineering',
    label: 'BMS College of Engineering, Basavanagudi, Bengaluru',
    area: 'Basavanagudi',
    lat: 12.941,
    lng: 77.5655,
    kind: 'campus',
  },
  {
    name: 'IISc Main Gate',
    label: 'Indian Institute of Science, Malleshwaram, Bengaluru',
    area: 'Mathikere',
    lat: 13.0219,
    lng: 77.5671,
    kind: 'campus',
  },
  {
    name: 'Manyata Tech Park Gate 2',
    label: 'Manyata Tech Park, Nagavara, Bengaluru',
    area: 'Nagavara',
    lat: 13.0458,
    lng: 77.6203,
    kind: 'campus',
  },
  {
    name: 'MG Road Metro Station',
    label: 'MG Road Metro Station, Bengaluru',
    area: 'CBD',
    lat: 12.9756,
    lng: 77.6066,
    kind: 'campus',
  },
  {
    name: 'PES University Ring Road',
    label: 'PES University, Banashankari, Bengaluru',
    area: 'Banashankari',
    lat: 12.9345,
    lng: 77.5345,
    kind: 'campus',
  },
  {
    name: 'Electronic City Phase 1',
    label: 'Electronic City Phase 1, Bengaluru',
    area: 'Electronic City',
    lat: 12.8452,
    lng: 77.6602,
    kind: 'campus',
  },
];

export const SEED_PARTNERS = [
  {
    code: 'PTR-101',
    name: 'Ravi K.',
    rating: 4.9,
    vehicle: 'EV Scooter · KA-03-EL-4821',
    lat: 12.9685,
    lng: 77.6341,
  },
  {
    code: 'PTR-102',
    name: 'Suresh M.',
    rating: 4.8,
    vehicle: 'EV Scooter · KA-01-EL-9104',
    lat: 12.9312,
    lng: 77.6184,
  },
  {
    code: 'PTR-103',
    name: 'Priya N.',
    rating: 4.95,
    vehicle: 'E-Cycle · KA-05-EC-2270',
    lat: 12.9395,
    lng: 77.5742,
  },
  {
    code: 'PTR-104',
    name: 'Imran S.',
    rating: 4.85,
    vehicle: 'EV Scooter · KA-04-EL-6612',
    lat: 13.0124,
    lng: 77.5892,
  },
];

export const SLOT_MAX_CAPACITY = Math.max(
  5,
  Number(process.env.SLOT_MAX_CAPACITY) || 25
);
export const GEOFENCE_RADIUS_METERS = Math.max(
  50,
  Number(process.env.GEOFENCE_RADIUS_METERS) || 250
);
export const THERMAL_SLA_MINUTES = 60;
export const MAX_OTP_ATTEMPTS = 5;
export const OTP_LOCK_MINUTES = 10;
export const OTP_TTL_HOURS = 24;
