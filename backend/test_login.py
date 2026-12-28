import urllib.request
import json
import random

url = 'http://127.0.0.1:8000/api/v1/auth/register'
data = {'name': 'test', 'email': f'test{random.randint(1,10000)}@test.com', 'password': 'password', 'role': 'patient'}
data = json.dumps(data).encode('utf-8')
req = urllib.request.Request(url, data=data, headers={'Content-Type': 'application/json'})

try:
    with urllib.request.urlopen(req) as response:
        print(response.read().decode('utf-8'))
except Exception as e:
    print(f"Error: {e}")
