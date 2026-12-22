import type { PlaceSuggestion } from '../types';

export interface CityEntry {
  id: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  homes?: PlaceSuggestion[];
  campuses?: PlaceSuggestion[];
}

export interface StateEntry {
  id: string;
  state: string;
  cities: CityEntry[];
}

function makeCity(
  state: string,
  city: string,
  lat: number,
  lng: number,
  homes?: PlaceSuggestion[],
  campuses?: PlaceSuggestion[]
): CityEntry {
  const slug = `${state}-${city}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return {
    id: slug,
    city,
    state,
    lat,
    lng,
    homes:
      homes || [
        {
          name: `${city} Central`,
          label: `Residential Sector, ${city}, ${state}`,
          lat: Number((lat + 0.018).toFixed(4)),
          lng: Number((lng - 0.016).toFixed(4)),
          kind: 'home',
        },
        {
          name: `${city} Civil Lines`,
          label: `Civil Lines, ${city}, ${state}`,
          lat: Number((lat + 0.012).toFixed(4)),
          lng: Number((lng + 0.014).toFixed(4)),
          kind: 'home',
        },
        {
          name: `${city} Model Town`,
          label: `Model Town, ${city}, ${state}`,
          lat: Number((lat - 0.014).toFixed(4)),
          lng: Number((lng - 0.018).toFixed(4)),
          kind: 'home',
        },
      ],
    campuses:
      campuses || [
        {
          name: `${city} University / Tech Hub`,
          label: `University Campus, ${city}, ${state}`,
          lat: Number((lat - 0.016).toFixed(4)),
          lng: Number((lng + 0.019).toFixed(4)),
          kind: 'campus',
        },
        {
          name: `${city} City Center`,
          label: `Main Business District, ${city}, ${state}`,
          lat: Number((lat + 0.004).toFixed(4)),
          lng: Number((lng + 0.005).toFixed(4)),
          kind: 'campus',
        },
        {
          name: `${city} Engineering Campus`,
          label: `Engineering & Tech Campus, ${city}, ${state}`,
          lat: Number((lat - 0.022).toFixed(4)),
          lng: Number((lng - 0.009).toFixed(4)),
          kind: 'campus',
        },
      ],
  };
}

export const INDIA_STATES: StateEntry[] = [
  {
    id: 'karnataka',
    state: 'Karnataka',
    cities: [
      makeCity(
        'Karnataka',
        'Bengaluru',
        12.9716,
        77.5946,
        [
          { name: 'Indiranagar 12th Main', label: 'Indiranagar 12th Main, Bengaluru', lat: 12.9719, lng: 77.6412, kind: 'home' },
          { name: 'Koramangala 4th Block', label: 'Koramangala 4th Block, Bengaluru', lat: 12.9352, lng: 77.6245, kind: 'home' },
          { name: 'Jayanagar 4th Block', label: 'Jayanagar 4th Block, Bengaluru', lat: 12.9255, lng: 77.5838, kind: 'home' },
        ],
        [
          { name: 'Christ University Central Campus', label: 'Christ University, Hosur Road, Bengaluru', lat: 12.9345, lng: 77.6061, kind: 'campus' },
          { name: 'RV College of Engineering', label: 'RV College of Engineering, Mysore Rd, Bengaluru', lat: 12.9237, lng: 77.4987, kind: 'campus' },
          { name: 'IISc Main Gate', label: 'Indian Institute of Science, Malleshwaram, Bengaluru', lat: 13.0219, lng: 77.5671, kind: 'campus' },
        ]
      ),
      makeCity('Karnataka', 'Mysuru', 12.2958, 76.6394),
      makeCity('Karnataka', 'Mangaluru', 12.9141, 74.856),
      makeCity('Karnataka', 'Hubballi-Dharwad', 15.3647, 75.124),
      makeCity('Karnataka', 'Belagavi', 15.8497, 74.4977),
      makeCity('Karnataka', 'Kalaburagi', 17.3297, 76.8343),
    ],
  },
  {
    id: 'andhra-pradesh',
    state: 'Andhra Pradesh',
    cities: [
      makeCity('Andhra Pradesh', 'Visakhapatnam', 17.6868, 83.2185),
      makeCity('Andhra Pradesh', 'Vijayawada', 16.5062, 80.648),
      makeCity('Andhra Pradesh', 'Guntur', 16.3067, 80.4365),
      makeCity('Andhra Pradesh', 'Tirupati', 13.6288, 79.4192),
      makeCity('Andhra Pradesh', 'Nellore', 14.4426, 79.9865),
      makeCity('Andhra Pradesh', 'Kurnool', 15.8281, 78.0373),
    ],
  },
  {
    id: 'arunachal-pradesh',
    state: 'Arunachal Pradesh',
    cities: [
      makeCity('Arunachal Pradesh', 'Itanagar', 27.0844, 93.6053),
      makeCity('Arunachal Pradesh', 'Naharlagun', 27.1056, 93.6952),
      makeCity('Arunachal Pradesh', 'Pasighat', 28.066, 95.326),
      makeCity('Arunachal Pradesh', 'Tawang', 27.586, 91.859),
    ],
  },
  {
    id: 'assam',
    state: 'Assam',
    cities: [
      makeCity('Assam', 'Guwahati', 26.1445, 91.7362),
      makeCity('Assam', 'Silchar', 24.8333, 92.7789),
      makeCity('Assam', 'Dibrugarh', 27.4728, 94.912),
      makeCity('Assam', 'Jorhat', 26.7509, 94.2037),
      makeCity('Assam', 'Tezpur', 26.6528, 92.7926),
    ],
  },
  {
    id: 'bihar',
    state: 'Bihar',
    cities: [
      makeCity('Bihar', 'Patna', 25.5941, 85.1376),
      makeCity('Bihar', 'Gaya', 24.7914, 85.0002),
      makeCity('Bihar', 'Bhagalpur', 25.2425, 86.9842),
      makeCity('Bihar', 'Muzaffarpur', 26.1209, 85.3647),
      makeCity('Bihar', 'Darbhanga', 26.1542, 85.8918),
    ],
  },
  {
    id: 'chhattisgarh',
    state: 'Chhattisgarh',
    cities: [
      makeCity('Chhattisgarh', 'Raipur', 21.2514, 81.6296),
      makeCity('Chhattisgarh', 'Bhilai', 21.1938, 81.3509),
      makeCity('Chhattisgarh', 'Bilaspur', 22.0797, 82.1409),
      makeCity('Chhattisgarh', 'Korba', 22.3595, 82.7501),
    ],
  },
  {
    id: 'delhi-ncr',
    state: 'Delhi NCR',
    cities: [
      makeCity(
        'Delhi NCR',
        'New Delhi',
        28.6139,
        77.209,
        [
          { name: 'Lajpat Nagar II', label: 'Lajpat Nagar II, New Delhi', lat: 28.5677, lng: 77.2433, kind: 'home' },
          { name: 'Hauz Khas', label: 'Hauz Khas Enclave, New Delhi', lat: 28.5494, lng: 77.2001, kind: 'home' },
          { name: 'Rohini Sector 7', label: 'Rohini Sector 7, New Delhi', lat: 28.7097, lng: 77.1157, kind: 'home' },
        ],
        [
          { name: 'DU North Campus', label: 'Delhi University North Campus, New Delhi', lat: 28.6892, lng: 77.2106, kind: 'campus' },
          { name: 'IIT Delhi', label: 'IIT Delhi Main Gate, Hauz Khas, New Delhi', lat: 28.545, lng: 77.1926, kind: 'campus' },
          { name: 'Connaught Place', label: 'Connaught Place Inner Circle, New Delhi', lat: 28.6315, lng: 77.2167, kind: 'campus' },
        ]
      ),
      makeCity('Delhi NCR', 'Dwarka', 28.5921, 77.046),
      makeCity('Delhi NCR', 'Rohini', 28.7495, 77.0565),
    ],
  },
  {
    id: 'goa',
    state: 'Goa',
    cities: [
      makeCity('Goa', 'Panaji', 15.4909, 73.8278),
      makeCity('Goa', 'Margao', 15.2832, 73.9862),
      makeCity('Goa', 'Vasco da Gama', 15.3982, 73.8113),
      makeCity('Goa', 'Mapusa', 15.5915, 73.809),
    ],
  },
  {
    id: 'gujarat',
    state: 'Gujarat',
    cities: [
      makeCity('Gujarat', 'Ahmedabad', 23.0225, 72.5714),
      makeCity('Gujarat', 'Surat', 21.1702, 72.8311),
      makeCity('Gujarat', 'Vadodara', 22.3072, 73.1812),
      makeCity('Gujarat', 'Rajkot', 22.3039, 70.8022),
      makeCity('Gujarat', 'Gandhinagar', 23.2156, 72.6369),
    ],
  },
  {
    id: 'haryana',
    state: 'Haryana',
    cities: [
      makeCity('Haryana', 'Gurugram', 28.4595, 77.0266),
      makeCity('Haryana', 'Faridabad', 28.4089, 77.3178),
      makeCity('Haryana', 'Panipat', 29.3909, 76.9635),
      makeCity('Haryana', 'Ambala', 30.3782, 76.7767),
      makeCity('Haryana', 'Rohtak', 28.8955, 76.6066),
    ],
  },
  {
    id: 'himachal-pradesh',
    state: 'Himachal Pradesh',
    cities: [
      makeCity('Himachal Pradesh', 'Shimla', 31.1048, 77.1734),
      makeCity('Himachal Pradesh', 'Dharamshala', 32.219, 76.3234),
      makeCity('Himachal Pradesh', 'Solan', 30.9045, 77.0967),
      makeCity('Himachal Pradesh', 'Mandi', 31.7087, 76.932),
    ],
  },
  {
    id: 'jammu-kashmir',
    state: 'Jammu & Kashmir',
    cities: [
      makeCity('Jammu & Kashmir', 'Srinagar', 34.0837, 74.7973),
      makeCity('Jammu & Kashmir', 'Jammu', 32.7266, 74.857),
      makeCity('Jammu & Kashmir', 'Anantnag', 33.7311, 75.1487),
      makeCity('Jammu & Kashmir', 'Udhampur', 32.916, 75.1416),
    ],
  },
  {
    id: 'jharkhand',
    state: 'Jharkhand',
    cities: [
      makeCity('Jharkhand', 'Ranchi', 23.3441, 85.3096),
      makeCity('Jharkhand', 'Jamshedpur', 22.8046, 86.2029),
      makeCity('Jharkhand', 'Dhanbad', 23.7957, 86.4304),
      makeCity('Jharkhand', 'Bokaro', 23.6693, 86.1511),
    ],
  },
  {
    id: 'kerala',
    state: 'Kerala',
    cities: [
      makeCity('Kerala', 'Kochi', 9.9312, 76.2673),
      makeCity('Kerala', 'Thiruvananthapuram', 8.5241, 76.9366),
      makeCity('Kerala', 'Kozhikode', 11.2588, 75.7804),
      makeCity('Kerala', 'Thrissur', 10.5276, 76.2144),
      makeCity('Kerala', 'Kollam', 8.8932, 76.6141),
    ],
  },
  {
    id: 'madhya-pradesh',
    state: 'Madhya Pradesh',
    cities: [
      makeCity('Madhya Pradesh', 'Indore', 22.7196, 75.8577),
      makeCity('Madhya Pradesh', 'Bhopal', 23.2599, 77.4126),
      makeCity('Madhya Pradesh', 'Jabalpur', 23.1815, 79.9864),
      makeCity('Madhya Pradesh', 'Gwalior', 26.2183, 78.1828),
      makeCity('Madhya Pradesh', 'Ujjain', 23.1765, 75.7885),
    ],
  },
  {
    id: 'maharashtra',
    state: 'Maharashtra',
    cities: [
      makeCity(
        'Maharashtra',
        'Mumbai',
        19.076,
        72.8777,
        [
          { name: 'Bandra West', label: 'Pali Hill, Bandra West, Mumbai', lat: 19.0607, lng: 72.8266, kind: 'home' },
          { name: 'Dadar East', label: 'Hindu Colony, Dadar East, Mumbai', lat: 19.0178, lng: 72.8478, kind: 'home' },
          { name: 'Powai Hiranandani', label: 'Hiranandani Gardens, Powai, Mumbai', lat: 19.1197, lng: 72.9051, kind: 'home' },
        ],
        [
          { name: 'IIT Bombay', label: 'IIT Bombay Main Gate, Powai, Mumbai', lat: 19.1334, lng: 72.9133, kind: 'campus' },
          { name: "St. Xavier's College", label: "St. Xavier's College, Fort, Mumbai", lat: 18.9426, lng: 72.8312, kind: 'campus' },
          { name: 'BKC Financial Hub', label: 'Bandra Kurla Complex, Mumbai', lat: 19.0653, lng: 72.868, kind: 'campus' },
        ]
      ),
      makeCity(
        'Maharashtra',
        'Pune',
        18.5204,
        73.8567,
        [
          { name: 'Kothrud', label: 'Paud Road, Kothrud, Pune', lat: 18.5074, lng: 73.8077, kind: 'home' },
          { name: 'Kalyani Nagar', label: 'Central Ave, Kalyani Nagar, Pune', lat: 18.5463, lng: 73.9033, kind: 'home' },
          { name: 'Baner', label: 'Baner Road, Pune', lat: 18.559, lng: 73.7868, kind: 'home' },
        ],
        [
          { name: 'COEP University', label: 'COEP Technological University, Shivajinagar, Pune', lat: 18.5293, lng: 73.8565, kind: 'campus' },
          { name: 'Symbiosis Viman Nagar', label: 'Symbiosis Campus, Viman Nagar, Pune', lat: 18.5679, lng: 73.9143, kind: 'campus' },
          { name: 'Hinjewadi Phase 1', label: 'Rajiv Gandhi Infotech Park, Hinjewadi, Pune', lat: 18.5913, lng: 73.7389, kind: 'campus' },
        ]
      ),
      makeCity('Maharashtra', 'Nagpur', 21.1458, 79.0882),
      makeCity('Maharashtra', 'Nashik', 19.9975, 73.7898),
      makeCity('Maharashtra', 'Thane', 19.2183, 72.9781),
    ],
  },
  {
    id: 'manipur',
    state: 'Manipur',
    cities: [
      makeCity('Manipur', 'Imphal', 24.817, 93.9368),
      makeCity('Manipur', 'Thoubal', 24.634, 93.985),
      makeCity('Manipur', 'Bishnupur', 24.6078, 93.7764),
    ],
  },
  {
    id: 'meghalaya',
    state: 'Meghalaya',
    cities: [
      makeCity('Meghalaya', 'Shillong', 25.5788, 91.8933),
      makeCity('Meghalaya', 'Tura', 25.5141, 90.2032),
      makeCity('Meghalaya', 'Jowai', 25.451, 92.2089),
    ],
  },
  {
    id: 'mizoram',
    state: 'Mizoram',
    cities: [
      makeCity('Mizoram', 'Aizawl', 23.7271, 92.7176),
      makeCity('Mizoram', 'Lunglei', 22.8856, 92.7484),
      makeCity('Mizoram', 'Champhai', 23.4566, 93.3282),
    ],
  },
  {
    id: 'nagaland',
    state: 'Nagaland',
    cities: [
      makeCity('Nagaland', 'Kohima', 25.6751, 94.1086),
      makeCity('Nagaland', 'Dimapur', 25.9091, 93.7266),
      makeCity('Nagaland', 'Mokokchung', 26.3227, 94.5138),
    ],
  },
  {
    id: 'odisha',
    state: 'Odisha',
    cities: [
      makeCity('Odisha', 'Bhubaneswar', 20.2961, 85.8245),
      makeCity('Odisha', 'Cuttack', 20.4625, 85.883),
      makeCity('Odisha', 'Rourkela', 22.2604, 84.8536),
      makeCity('Odisha', 'Puri', 19.8135, 85.8312),
      makeCity('Odisha', 'Sambalpur', 21.4669, 83.9812),
    ],
  },
  {
    id: 'punjab',
    state: 'Punjab',
    cities: [
      makeCity('Punjab', 'Chandigarh', 30.7333, 76.7794),
      makeCity('Punjab', 'Ludhiana', 30.901, 75.8573),
      makeCity('Punjab', 'Amritsar', 31.634, 74.8723),
      makeCity('Punjab', 'Jalandhar', 31.326, 75.5762),
      makeCity('Punjab', 'Patiala', 30.3398, 76.3869),
    ],
  },
  {
    id: 'rajasthan',
    state: 'Rajasthan',
    cities: [
      makeCity('Rajasthan', 'Jaipur', 26.9124, 75.7873),
      makeCity('Rajasthan', 'Jodhpur', 26.2389, 73.0243),
      makeCity('Rajasthan', 'Udaipur', 24.5854, 73.7125),
      makeCity('Rajasthan', 'Kota', 25.2138, 75.8648),
      makeCity('Rajasthan', 'Ajmer', 26.4499, 74.6399),
    ],
  },
  {
    id: 'sikkim',
    state: 'Sikkim',
    cities: [
      makeCity('Sikkim', 'Gangtok', 27.3389, 88.6065),
      makeCity('Sikkim', 'Namchi', 27.167, 88.3639),
      makeCity('Sikkim', 'Mangan', 27.5082, 88.5341),
    ],
  },
  {
    id: 'tamil-nadu',
    state: 'Tamil Nadu',
    cities: [
      makeCity(
        'Tamil Nadu',
        'Chennai',
        13.0827,
        80.2707,
        [
          { name: 'Adyar', label: 'Gandhi Nagar, Adyar, Chennai', lat: 13.0012, lng: 80.2565, kind: 'home' },
          { name: 'Anna Nagar', label: '2nd Avenue, Anna Nagar, Chennai', lat: 13.085, lng: 80.2101, kind: 'home' },
          { name: 'T. Nagar', label: 'Usman Road, T. Nagar, Chennai', lat: 13.0418, lng: 80.2341, kind: 'home' },
        ],
        [
          { name: 'IIT Madras', label: 'IIT Madras Gajendra Circle, Adyar, Chennai', lat: 12.9915, lng: 80.2337, kind: 'campus' },
          { name: 'Anna University', label: 'Anna University, Guindy, Chennai', lat: 13.0111, lng: 80.2363, kind: 'campus' },
          { name: 'Tidel Park', label: 'Tidel Park, Taramani, Chennai', lat: 12.9896, lng: 80.2485, kind: 'campus' },
        ]
      ),
      makeCity('Tamil Nadu', 'Coimbatore', 11.0168, 76.9558),
      makeCity('Tamil Nadu', 'Madurai', 9.9252, 78.1198),
      makeCity('Tamil Nadu', 'Tiruchirappalli', 10.7905, 78.7047),
      makeCity('Tamil Nadu', 'Vellore', 12.9165, 79.1325),
    ],
  },
  {
    id: 'telangana',
    state: 'Telangana',
    cities: [
      makeCity(
        'Telangana',
        'Hyderabad',
        17.385,
        78.4867,
        [
          { name: 'Banjara Hills', label: 'Road No 12, Banjara Hills, Hyderabad', lat: 17.4156, lng: 78.4347, kind: 'home' },
          { name: 'Madhapur', label: 'Ayyappa Society, Madhapur, Hyderabad', lat: 17.4483, lng: 78.3915, kind: 'home' },
          { name: 'Kukatpally', label: 'KPHB Colony, Kukatpally, Hyderabad', lat: 17.4948, lng: 78.3996, kind: 'home' },
        ],
        [
          { name: 'IIIT Hyderabad', label: 'IIIT Hyderabad, Gachibowli, Hyderabad', lat: 17.4455, lng: 78.3489, kind: 'campus' },
          { name: 'HITEC City', label: 'Cyber Towers, HITEC City, Hyderabad', lat: 17.4504, lng: 78.3812, kind: 'campus' },
          { name: 'Osmania University', label: 'Osmania University, Tarnaka, Hyderabad', lat: 17.414, lng: 78.5287, kind: 'campus' },
        ]
      ),
      makeCity('Telangana', 'Warangal', 17.9689, 79.5941),
      makeCity('Telangana', 'Nizamabad', 18.6725, 78.0941),
      makeCity('Telangana', 'Karimnagar', 18.4386, 79.1288),
    ],
  },
  {
    id: 'tripura',
    state: 'Tripura',
    cities: [
      makeCity('Tripura', 'Agartala', 23.8315, 91.2868),
      makeCity('Tripura', 'Udaipur', 23.534, 91.487),
      makeCity('Tripura', 'Dharmanagar', 24.3667, 92.1667),
    ],
  },
  {
    id: 'uttar-pradesh',
    state: 'Uttar Pradesh',
    cities: [
      makeCity('Uttar Pradesh', 'Lucknow', 26.8467, 80.9462),
      makeCity('Uttar Pradesh', 'Noida', 28.5355, 77.391),
      makeCity('Uttar Pradesh', 'Kanpur', 26.4499, 80.3319),
      makeCity('Uttar Pradesh', 'Varanasi', 25.3176, 82.9739),
      makeCity('Uttar Pradesh', 'Agra', 27.1767, 78.0081),
      makeCity('Uttar Pradesh', 'Prayagraj', 25.4358, 81.8463),
    ],
  },
  {
    id: 'uttarakhand',
    state: 'Uttarakhand',
    cities: [
      makeCity('Uttarakhand', 'Dehradun', 30.3165, 78.0322),
      makeCity('Uttarakhand', 'Roorkee', 29.8543, 77.888),
      makeCity('Uttarakhand', 'Haridwar', 29.9457, 78.1642),
      makeCity('Uttarakhand', 'Haldwani', 29.2183, 79.513),
    ],
  },
  {
    id: 'west-bengal',
    state: 'West Bengal',
    cities: [
      makeCity('West Bengal', 'Kolkata', 22.5726, 88.3639),
      makeCity('West Bengal', 'Howrah', 22.5958, 88.2636),
      makeCity('West Bengal', 'Siliguri', 26.7271, 88.3953),
      makeCity('West Bengal', 'Durgapur', 23.5204, 87.3119),
      makeCity('West Bengal', 'Kharagpur', 22.346, 87.232),
    ],
  },
];

export const DEFAULT_CITY: CityEntry = INDIA_STATES[0].cities[0]; // Bengaluru, Karnataka
